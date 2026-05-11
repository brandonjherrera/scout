const express = require('express');
const pool = require('../config/database');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const { outcome, persona_id } = req.query;
    const params = [];
    const conditions = ['1=1'];

    if (outcome) { params.push(outcome); conditions.push(`pr.outcome = $${params.length}`); }
    if (persona_id) { params.push(persona_id); conditions.push(`pr.persona_id = $${params.length}`); }

    const result = await pool.query(
      `SELECT pr.*, pe.name AS persona_name, pe.handle AS persona_handle
       FROM predictions pr
       LEFT JOIN personas pe ON pr.persona_id = pe.id
       WHERE ${conditions.join(' AND ')}
       ORDER BY pr.predicted_at DESC
       LIMIT 100`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch predictions' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT pr.*, pe.name AS persona_name
       FROM predictions pr
       LEFT JOIN personas pe ON pr.persona_id = pe.id
       WHERE pr.id = $1`,
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Prediction not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch prediction' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { persona_id, signal_id, claim, direction, tickers, timeframe, predicted_at } = req.body;
    if (!persona_id || !claim) return res.status(400).json({ error: 'persona_id and claim are required' });

    const result = await pool.query(
      `INSERT INTO predictions (persona_id, signal_id, claim, direction, tickers, timeframe, predicted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [persona_id, signal_id, claim, direction, tickers || [], timeframe, predicted_at || new Date()]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create prediction' });
  }
});

router.patch('/:id/outcome', async (req, res) => {
  try {
    const { outcome, outcome_notes } = req.body;
    const valid = ['correct', 'incorrect', 'pending'];
    if (!valid.includes(outcome)) return res.status(400).json({ error: `outcome must be one of: ${valid.join(', ')}` });

    const result = await pool.query(
      `UPDATE predictions
       SET outcome = $1, outcome_notes = $2, outcome_date = NOW()
       WHERE id = $3 RETURNING *`,
      [outcome, outcome_notes, req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Prediction not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update outcome' });
  }
});

module.exports = router;
