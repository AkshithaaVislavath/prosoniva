const Track = require('../models/Track');
const sampleTracks = require('../data/sampleTracks');
const axios = require('axios');

const SPOTIFY_API_URL = 'https://v1.nocodeapi.com/srijakompelli/spotify/vNqOiqHByEOISGar';

exports.search = async (req, res) => {
  const q = req.query.q?.toLowerCase() || '';
  console.log('Search called with q:', q);
  try {
    // Fetch from Spotify API
    const spotifyResponse = await axios.get(`${SPOTIFY_API_URL}/search`, {
      params: {
        q: q || 'popular',
        type: 'track',
        limit: 20
      }
    });

    // Check if response has tracks
    if (!spotifyResponse.data || !spotifyResponse.data.tracks || !spotifyResponse.data.tracks.items) {
      console.error('Unexpected response structure:', spotifyResponse.data);
      return res.status(500).json({ error: 'Unexpected API response structure' });
    }

    const spotifyTracks = spotifyResponse.data.tracks.items.map(track => {
      const hasPreview = !!track.preview_url;
      return {
        title: track.name,
        artist: track.artists.map(a => a.name).join(', '),
        genre: track.album.genres ? track.album.genres.join(', ') : 'Unknown',
        duration: `${Math.floor(track.duration_ms / 60000)}:${((track.duration_ms % 60000) / 1000).toFixed(0).padStart(2, '0')}`,
        url: track.preview_url || track.external_urls.spotify,
        coverImage: track.album.images[0]?.url || 'https://via.placeholder.com/300',
        moods: ['popular'], // Default mood
        hasPreview: hasPreview
      };
    });

    res.json(spotifyTracks);
  } catch (err) {
    console.error('Search error:', err.message);
    res.status(500).json({ error: 'Failed to fetch tracks from Spotify' });
  }
};

exports.getTracks = async (req, res) => {
  try {
    // If a mood query is provided, return saved tracks from the DB that match the mood
    const moodQuery = req.query.mood;
    if (moodQuery) {
      console.log('Fetching tracks for mood:', moodQuery);
      const regex = new RegExp(`^${moodQuery}$`, 'i');
      
      // 1. Find matching tracks in DB
      const dbTracks = await Track.find({ moods: { $in: [regex] } }).lean();
      
      // 2. Find matching tracks in sampleTracks.js
      const sampled = sampleTracks.filter(t => {
        const moods = Array.isArray(t.mood) ? t.mood : (t.mood ? [t.mood] : []);
        return moods.some(m => regex.test(m));
      });

      // Map DB documents to the same response shape
      const mappedDb = dbTracks.map(t => ({
        _id: t._id,
        title: t.title,
        artist: t.artist,
        genre: t.genre,
        duration: t.duration,
        url: t.url,
        coverImage: t.coverImage || 'https://via.placeholder.com/300',
        moods: t.moods || [],
        hasPreview: !!t.url && !t.url.includes('open.spotify.com')
      }));

      // Map sample tracks to consistent shape
      const mappedSampled = sampled.map(t => ({
        title: t.title,
        artist: t.artist,
        genre: t.genre,
        duration: t.duration,
        url: t.url,
        coverImage: t.coverImage || 'https://via.placeholder.com/300',
        moods: Array.isArray(t.mood) ? t.mood : [t.mood],
        hasPreview: true
      }));

      // Combine results: sample tracks first (they are more reliable)
      return res.json([...mappedSampled, ...mappedDb]);
    }

    // Fetch popular tracks from Spotify using search
    const spotifyResponse = await axios.get(`${SPOTIFY_API_URL}/search`, {
      params: {
        q: 'popular',
        type: 'track',
        limit: 20
      }
    });

    const spotifyTracks = spotifyResponse.data.tracks.items.map(track => {
      const hasPreview = !!track.preview_url;
      return {
        title: track.name,
        artist: track.artists.map(a => a.name).join(', '),
        genre: track.album.genres ? track.album.genres.join(', ') : 'Unknown',
        duration: `${Math.floor(track.duration_ms / 60000)}:${((track.duration_ms % 60000) / 1000).toFixed(0).padStart(2, '0')}`,
        url: track.preview_url || track.external_urls.spotify,
        coverImage: track.album.images[0]?.url || 'https://via.placeholder.com/300',
        moods: ['popular'], // Default mood
        hasPreview: hasPreview
      };
    });

    res.json(spotifyTracks);
  } catch (err) {
    console.error('Get tracks error:', err.message);
    res.status(500).json({ error: 'Failed to fetch tracks' });
  }
};

exports.saveTrack = async (req, res) => {
  try {
    const { title, artist, genre, url, duration, coverImage, mood } = req.body;
    let track = await Track.findOne({ url });
    if (!track) {
      track = new Track({ title, artist, genre, url, duration, coverImage, metadata: {}, moods: Array.isArray(mood) ? mood : (mood ? [mood] : []) });
      await track.save();
    }
    res.json(track);
  } catch (err) {
    console.error(err);
    res.status(500).send('Server error');
  }
};

exports.proxyAudio = async (req, res) => {
  try {
    const { url } = req.query;
    if (!url) return res.status(400).send('URL required');

    console.log('Proxying:', url);
    const response = await axios({
      method: 'get',
      url: url,
      responseType: 'stream',
      validateStatus: (status) => status < 400,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36',
        'Accept': 'audio/mpeg,audio/*;q=0.9,*/*;q=0.8',
        'Referer': url.includes('pixabay') ? 'https://pixabay.com/' : (url.includes('mixkit') ? 'https://mixkit.co/' : url),
        'Range': req.headers.range || 'bytes=0-'
      }
    });

    // Pass through relevant audio headers
    if (response.headers['content-type']) res.setHeader('Content-Type', response.headers['content-type']);
    if (response.headers['content-range']) res.setHeader('Content-Range', response.headers['content-range']);
    if (response.headers['accept-ranges']) res.setHeader('Accept-Ranges', 'bytes');
    
    res.status(response.status || 200);
    response.data.pipe(res);
  } catch (err) {
    console.error('Proxy error:', err.message);
    res.status(500).json({ error: 'Proxy failed', message: err.message, url: req.query?.url });
  }
};
