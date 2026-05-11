const express = require('express');
const pool = require('../config/database');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM feed_sources ORDER BY category, name'
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch feeds' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { name, type = 'rss', url, category, fetch_interval_minutes = 60 } = req.body;
    if (!name || !url) return res.status(400).json({ error: 'name and url are required' });

    const result = await pool.query(
      `INSERT INTO feed_sources (name, type, url, category, fetch_interval_minutes)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [name, type, url, category, fetch_interval_minutes]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create feed' });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const { enabled, name, category, fetch_interval_minutes } = req.body;
    const result = await pool.query(
      `UPDATE feed_sources
       SET enabled = COALESCE($1, enabled),
           name = COALESCE($2, name),
           category = COALESCE($3, category),
           fetch_interval_minutes = COALESCE($4, fetch_interval_minutes)
       WHERE id = $5 RETURNING *`,
      [enabled, name, category, fetch_interval_minutes, req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Feed not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update feed' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM feed_sources WHERE id = $1 RETURNING id', [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Feed not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete feed' });
  }
});

module.exports = router;
