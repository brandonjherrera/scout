const crypto = require('crypto');
const pool = require('../config/database');

module.exports = async (req, res, next) => {
  const key = req.headers['x-api-key'];
  if (!key) return res.status(401).json({ error: 'Missing X-Api-Key header' });

  const hash = crypto.createHash('sha256').update(key).digest('hex');

  let result;
  try {
    result = await pool.query('SELECT id FROM api_keys WHERE key_hash = $1', [hash]);
  } catch (err) {
    console.error('[auth] DB error:', err.message);
    return res.status(500).json({ error: 'Auth check failed' });
  }

  if (!result.rows.length) return res.status(401).json({ error: 'Invalid API key' });

  pool.query('UPDATE api_keys SET last_used_at = NOW() WHERE key_hash = $1', [hash]).catch(() => {});
  next();
};
