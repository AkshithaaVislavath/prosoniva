import React, { useState, useEffect, useRef } from 'react';
import api from '../services/api';

const ActionMenu = ({ track, onAddFavorite, onAddDiary, onAddToPlaylist }) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="action-menu" ref={menuRef}>
      <button className="three-dots" onClick={(e) => { e.stopPropagation(); setIsOpen(!isOpen); }}>⋯</button>
      {isOpen && (
        <div className="menu-dropdown">
          <button onClick={(e) => { e.stopPropagation(); onAddFavorite(track); setIsOpen(false); }}>❤ Add to Favorites</button>
          <button onClick={(e) => { e.stopPropagation(); onAddDiary(track); setIsOpen(false); }}>📝 Add Diary Note</button>
          <button onClick={(e) => { e.stopPropagation(); onAddToPlaylist(track); setIsOpen(false); }}>➕ Add to Playlist</button>
        </div>
      )}
    </div>
  );
};

export default function Search() {
  const [q, setQ] = useState('');
  const [tracks, setTracks] = useState([]);
  const [moodFilterState, setMoodFilterState] = useState('');
  const [loading, setLoading] = useState(true);
  const [allTracks, setAllTracks] = useState([]);
  const [playingTrack, setPlayingTrack] = useState(null);
  const audioRef = useRef(null);

  useEffect(() => {
    loadTracks();
  }, []);

  const loadTracks = async () => {
    try {
      const { data } = await api.get('/tracks');
      // Normalize moods: some responses use `mood` (singular) while saved tracks use `moods` array
      const normalized = (data || []).map(t => ({
        ...t,
        moods: Array.isArray(t.moods) ? t.moods : (Array.isArray(t.mood) ? t.mood : (t.mood ? [t.mood] : []))
      }));
      setTracks(normalized);
      setAllTracks(normalized);
      setLoading(false);
    } catch (err) {
      console.error('Failed to load tracks:', err);
      setLoading(false);
    }
  };

  // When a mood filter is selected, fetch saved tracks from server that match the mood
  useEffect(() => {
    const fetchByMood = async () => {
      if (!moodFilterState) {
        // restore previously loaded tracks
        setTracks(allTracks);
        return;
      }
      try {
        const { data } = await api.get('/tracks', { params: { mood: moodFilterState } });
        const normalized = (data || []).map(t => ({
          ...t,
          moods: Array.isArray(t.moods) ? t.moods : (Array.isArray(t.mood) ? t.mood : (t.mood ? [t.mood] : [])),
          hasPreview: !!t.url
        }));
        setTracks(normalized);
      } catch (err) {
        console.error('Failed to fetch tracks by mood:', err);
      }
    };
    fetchByMood();
  }, [moodFilterState]);

  const search = async (e) => {
    e?.preventDefault();
    try {
      const { data } = await api.get('/tracks/search', { params: { q } });
      setTracks(data);
    } catch (err) {
      console.error('Search failed:', err);
    }
  };

  const save = async (track) => {
    try {
      await api.post('/tracks', track);
      alert('Added to your library!');
    } catch (err) {
      alert('Failed to add to library');
    }
  };

  const addFavorite = async (track) => {
    try {
      const payload = track._id ? { trackId: track._id } : { url: track.url, title: track.title, artist: track.artist, genre: track.genre, coverImage: track.coverImage };
      await api.post('/users/favorites', payload);
      alert('Added to favorites');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add favorite');
    }
  };

  const addDiary = async (track) => {
    try {
      const mood = prompt('Enter mood (happy, sad, romantic, energetic, peaceful, nostalgic, party, study, devotional, love):');
      if (!mood) return;
      const notes = prompt('Optional notes:');
      let trackId = track._id || track.id;
      if (!trackId) {
        // ensure track exists in DB by adding to favorites (creates the track) and get id
        const favResp = await api.post('/users/favorites', { url: track.url, title: track.title, artist: track.artist, genre: track.genre, coverImage: track.coverImage });
        trackId = favResp.data.trackId;
      }
      const response = await api.post('/diary', { track: trackId, mood, text: notes });
      alert('Diary entry added');
    } catch (err) {
      console.error('Diary error:', err);
      const errorMessage = err.response?.data?.message || 'Failed to add diary entry';
      alert(errorMessage);
    }
  };

  const addToPlaylist = async (track) => {
    try {
      const { data: lists } = await api.get('/playlists/me');
      if (!lists || lists.length === 0) {
        if (!confirm('No playlists found. Create one now?')) return;
        const title = prompt('Playlist title:');
        if (!title) return;
        const created = await api.post('/playlists', { title, description: '', moodTags: [] });
        lists.push(created.data || created);
      }
      const listNames = lists.map((l, i) => `${i+1}. ${l.title}`).join('\n');
      const choice = prompt('Choose playlist number:\n' + listNames);
      const idx = parseInt(choice || '', 10) - 1;
      if (isNaN(idx) || idx < 0 || idx >= lists.length) return alert('Invalid choice');
      const playlist = lists[idx];
      // append track id (ensure track exists in DB)
      let trackId = track._id || track.id;
      if (!trackId) {
        const favResp = await api.post('/users/favorites', { url: track.url, title: track.title, artist: track.artist, genre: track.genre, coverImage: track.coverImage });
        trackId = favResp.data.trackId;
      }
      const updatedTracks = Array.isArray(playlist.tracks) ? [...playlist.tracks.map(t=>t._id || t), trackId] : [trackId];
      await api.put(`/playlists/${playlist._id}`, { tracks: updatedTracks });
      alert('Track added to playlist');
    } catch (err) {
      console.error(err);
      alert('Failed to add to playlist');
    }
  };

  const togglePlay = async (track) => {
    const isPlayableAudio = track.url && !track.url.includes('open.spotify.com');
    
    if (playingTrack && playingTrack.url === track.url) {
      if (audioRef.current && isPlayableAudio) {
        audioRef.current.pause();
      }
      setPlayingTrack(null);
    } else {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      
      setPlayingTrack(track);
      
      if (isPlayableAudio && audioRef.current) {
        const proxyUrl = `http://localhost:3001/api/tracks/proxy?url=${encodeURIComponent(track.url)}`;
        audioRef.current.src = proxyUrl;
        try {
          await audioRef.current.play();
        } catch (err) {
          console.error('Playback failed:', err);
          alert('Unable to play this track.');
        }
      } else if (!isPlayableAudio && !track.url) {
        alert('This track is not available for playback.');
      }
    }
  };

  const filteredTracks = tracks
    .map(t => ({ ...t, moods: Array.isArray(t.moods) ? t.moods : (t.mood ? [t.mood] : []) }))
    .filter(track => {
      // text query filters title/artist/genre
      if (q) {
        const ql = q.toLowerCase();
        if (
          track.title.toLowerCase().includes(ql) ||
          track.artist.toLowerCase().includes(ql) ||
          (track.genre || '').toLowerCase().includes(ql)
        ) return true;
        // if mood filter is set as text query fallback, still allow mood matching
      }
      // mood filter (explicit tag click)
      if (moodFilterState) {
        const mf = moodFilterState.toLowerCase();
        if (Array.isArray(track.moods) && track.moods.map(m=>m.toLowerCase()).includes(mf)) return true;
        // also check singular `mood` prop if present
        if (track.mood && (Array.isArray(track.mood) ? track.mood.map(m=>m.toLowerCase()).includes(mf) : String(track.mood).toLowerCase() === mf)) return true;
        return false;
      }
      // if no filters, include all tracks
      return true;
    });

  if (loading) {
    return <div className="search-box">Loading...</div>;
  }

  const moodFilter = (m) => {
    // set explicit mood filter; clicking the same mood toggles it off
    if (!m) { setMoodFilterState(''); setQ(''); return; }
    if (moodFilterState && moodFilterState.toLowerCase() === m.toLowerCase()) {
      setMoodFilterState('');
      setQ('');
    } else {
      setMoodFilterState(m);
      setQ('');
    }
  };

  return (
    <div className="search-container">
      <div className="search-inner">
        <h2 style={{ marginBottom: '1.5rem', fontWeight: 700 }}>Discover Music</h2>
        <div className="mood-container">
          {['happy', 'sad', 'study', 'devotional', 'love'].map(mood => (
            <button 
              key={mood}
              className={`mood-btn ${moodFilterState === mood ? 'active' : ''}`}
              onClick={() => moodFilter(mood)}
            >
              {mood.charAt(0).toUpperCase() + mood.slice(1)}
            </button>
          ))}
        </div>
        <form onSubmit={search}>
          <input 
            className="search-field"
            value={q} 
            onChange={e => setQ(e.target.value)}
            placeholder="Search by title, artist, or genre..."
          />
        </form>
      </div>
      
      <div className="track-grid">
        {filteredTracks.map(track => (
          <div key={track.url} className="track-card">
            <div className="track-image-container">
              <img
                src={track.coverImage}
                alt={track.title}
                className="track-image"
              />
              <div className="play-overlay" onClick={() => togglePlay(track)}>
                <div className="play-circle">
                  {playingTrack && playingTrack.url === track.url ? '⏸️' : '▶️'}
                </div>
              </div>
            </div>
            <div className="track-info">
              <h3 className="track-title">{track.title}</h3>
              <p className="track-artist">{track.artist}</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '8px' }}>
                {(track.moods || []).slice(0,3).map((m, idx) => (
                  <span key={idx} className="mood-tag-small">{m}</span>
                ))}
              </div>
              <div className="track-actions" style={{ marginTop: '1.2rem' }}>
                <ActionMenu
                  track={track}
                  onAddFavorite={addFavorite}
                  onAddDiary={addDiary}
                  onAddToPlaylist={addToPlaylist}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {playingTrack && (
        <div className="player-bar">
          <div className="player-info">
            <img src={playingTrack.coverImage} alt="" className="player-img" />
            <div className="player-text">
              <h4>{playingTrack.title}</h4>
              <p>{playingTrack.artist}</p>
            </div>
          </div>

          <div className="player-controls">
            <div className="control-btns">
              <button className="circle-btn" onClick={() => {
                const currentIdx = filteredTracks.findIndex(t => t.url === playingTrack?.url);
                if (currentIdx > 0) {
                  setPlayingTrack(null);
                  setTimeout(() => togglePlay(filteredTracks[currentIdx - 1]), 50);
                }
              }}>⏮</button>
              
              <div className="audio-wrapper">
                {playingTrack.url && !playingTrack.url.includes('open.spotify.com') ? (
                  <div className="audio-placeholder-for-ref">
                    {/* Audio is handled via the global ref */}
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Playing...</span>
                  </div>
                ) : null}
              </div>

              <button className="circle-btn" onClick={() => {
                const currentIdx = filteredTracks.findIndex(t => t.url === playingTrack?.url);
                if (currentIdx !== -1 && currentIdx < filteredTracks.length - 1) {
                  setPlayingTrack(null);
                  setTimeout(() => togglePlay(filteredTracks[currentIdx + 1]), 50);
                }
              }}>⏭</button>
            </div>
          </div>

          {playingTrack.url && playingTrack.url.includes('open.spotify.com') && (
            <div style={{ position: 'absolute', bottom: '100%', right: '2rem', marginBottom: '1rem' }}>
              <iframe 
                src={`https://open.spotify.com/embed/track/${playingTrack.url.match(/track\/([a-zA-Z0-9]+)/)?.[1]}`} 
                width="300" 
                height="80" 
                frameBorder="0" 
                allowtransparency="true" 
                allow="encrypted-media"
                style={{ borderRadius: '12px', boxShadow: '0 10px 30px rgba(0,0,0,0.5)' }}
              ></iframe>
            </div>
          )}
        </div>
      )}
      <audio ref={audioRef} style={{ display: 'none' }} onEnded={() => setPlayingTrack(null)} />
    </div>
  );
}