const express = require('express');
const pool = require('../config/database');
const { generateBriefing } = require('../services/briefingGenerator');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, date, type, content, created_at FROM briefings ORDER BY date DESC LIMIT 30'
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch briefings' });
  }
});

router.get('/:date', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM briefings WHERE date = $1 AND type = $2',
      [req.params.date, req.query.type || 'daily']
    );
    if (!result.rows.length) return res.status(404).json({ error: 'No briefing for that date' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch briefing' });
  }
});

router.post('/generate', async (req, res) => {
  try {
    const { date } = req.body;
    const briefing = await generateBriefing(date || null);
    res.json(briefing);
  } catch (err) {
    console.error('[briefings] Generate error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
