const express = require('express');
const pool = require('../config/database');
const { ingestBookmarks } = require('../services/bookmarkIngester');
const { ingestRssFeeds } = require('../services/rssIngester');

const router = express.Router();

// POST /api/v1/ingest/bookmarks
// Accepts our simple format [{url, title, text, author}]
// or raw twitter-web-exporter JSON {tweets: [...]}
router.post('/bookmarks', async (req, res) => {
  try {
    const data = req.body;
    if (!data) return res.status(400).json({ error: 'Request body required' });

    const result = await ingestBookmarks(pool, data);
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('[ingest] Bookmarks error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/v1/ingest/rss — manual trigger
router.post('/rss', async (req, res) => {
  try {
    const result = await ingestRssFeeds();
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('[ingest] RSS error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
