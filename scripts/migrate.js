#!/usr/bin/env node
// Usage: node scripts/migrate.js

require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

async function migrate() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const sql = fs.readFileSync(
      path.join(__dirname, '../migrations/001_initial_schema.sql'),
      'utf8'
    );
    await pool.query(sql);
    console.log('Migration 001 complete — scout_db schema ready.');
  } finally {
    await pool.end();
  }
}

migrate().catch(err => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
