const express = require('express');
const pool = require('../config/database');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM personas ORDER BY name ASC'
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch personas' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const [persona, signals] = await Promise.all([
      pool.query('SELECT * FROM personas WHERE id = $1', [req.params.id]),
      pool.query(
        `SELECT id, title, summary, category, sentiment, ingested_at, persona_role
         FROM signals WHERE persona_id = $1 ORDER BY ingested_at DESC LIMIT 20`,
        [req.params.id]
      ),
    ]);
    if (!persona.rows.length) return res.status(404).json({ error: 'Persona not found' });
    res.json({ ...persona.rows[0], recent_signals: signals.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch persona' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { name, handle, role, bio, sectors, sources, persona_type } = req.body;
    if (!name) return res.status(400).json({ error: 'name is required' });

    const result = await pool.query(
      `INSERT INTO personas (name, handle, role, bio, sectors, sources, persona_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [name, handle, role, bio, sectors || [], sources || [], persona_type || 'individual']
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create persona' });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const { name, handle, role, bio, sectors, sources, persona_type } = req.body;
    const result = await pool.query(
      `UPDATE personas
       SET name = COALESCE($1, name),
           handle = COALESCE($2, handle),
           role = COALESCE($3, role),
           bio = COALESCE($4, bio),
           sectors = COALESCE($5, sectors),
           sources = COALESCE($6, sources),
           persona_type = COALESCE($7, persona_type),
           updated_at = NOW()
       WHERE id = $8 RETURNING *`,
      [name, handle, role, bio, sectors, sources, persona_type, req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Persona not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update persona' });
  }
});

module.exports = router;
