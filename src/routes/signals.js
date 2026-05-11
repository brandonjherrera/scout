const express = require('express');
const pool = require('../config/database');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const { category, sentiment, ticker, source_type, limit = 50, offset = 0 } = req.query;
    const params = [];
    const conditions = ['1=1'];

    if (category) { params.push(category); conditions.push(`category = $${params.length}`); }
    if (sentiment) { params.push(sentiment); conditions.push(`sentiment = $${params.length}`); }
    if (source_type) { params.push(source_type); conditions.push(`source_type = $${params.length}`); }
    if (ticker) { params.push(`{${ticker.toUpperCase()}}`); conditions.push(`tickers @> $${params.length}`); }

    params.push(Math.min(Number(limit), 200), Number(offset));
    const sql = `SELECT id, source_type, source_url, title, summary, category, sentiment,
                        confidence_score, tickers, sectors, persona_id, persona_role,
                        source_count, ingested_at, published_at
                 FROM signals
                 WHERE ${conditions.join(' AND ')}
                 ORDER BY ingested_at DESC
                 LIMIT $${params.length - 1} OFFSET $${params.length}`;

    const result = await pool.query(sql, params);
    res.json(result.rows);
  } catch (err) {
    console.error('[signals] GET / error:', err.message);
    res.status(500).json({ error: 'Failed to fetch signals' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM signals WHERE id = $1', [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Signal not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch signal' });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const { category, sentiment, summary } = req.body;
    const result = await pool.query(
      `UPDATE signals SET category = COALESCE($1, category),
                          sentiment = COALESCE($2, sentiment),
                          summary = COALESCE($3, summary)
       WHERE id = $4 RETURNING *`,
      [category, sentiment, summary, req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Signal not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update signal' });
  }
});

module.exports = router;
