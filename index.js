require('dotenv').config();
const express = require('express');
const cron = require('node-cron');

const auth = require('./src/middleware/auth');
const signalsRouter = require('./src/routes/signals');
const personasRouter = require('./src/routes/personas');
const predictionsRouter = require('./src/routes/predictions');
const briefingsRouter = require('./src/routes/briefings');
const ingestRouter = require('./src/routes/ingest');
const feedsRouter = require('./src/routes/feeds');

const { ingestRssFeeds } = require('./src/services/rssIngester');
const { enrichBatch } = require('./src/services/enrichment');
const { generateBriefing } = require('./src/services/briefingGenerator');

const app = express();
app.use(express.json({ limit: '10mb' }));

// Health check — no auth required
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'scout', timestamp: new Date().toISOString() });
});

// All API routes require auth
app.use('/api/v1/signals', auth, signalsRouter);
app.use('/api/v1/personas', auth, personasRouter);
app.use('/api/v1/predictions', auth, predictionsRouter);
app.use('/api/v1/briefings', auth, briefingsRouter);
app.use('/api/v1/ingest', auth, ingestRouter);
app.use('/api/v1/feeds', auth, feedsRouter);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('[scout] Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ─── Scheduled Jobs ────────────────────────────────────────────────────────

// Ingest RSS feeds every hour
cron.schedule('0 * * * *', async () => {
  console.log('[cron] RSS ingest starting...');
  try {
    const result = await ingestRssFeeds();
    console.log(`[cron] RSS ingest: ${result.totalInserted} new signals`);
  } catch (err) {
    console.error('[cron] RSS ingest error:', err.message);
  }
});

// Enrich un-processed signals every 2 hours
cron.schedule('0 */2 * * *', async () => {
  console.log('[cron] Enrichment batch starting...');
  try {
    const result = await enrichBatch(100);
    console.log(`[cron] Enriched: ${result.enriched}/${result.processed}`);
  } catch (err) {
    console.error('[cron] Enrichment error:', err.message);
  }
});

// Generate daily briefing at 7:45 AM
cron.schedule('45 7 * * *', async () => {
  console.log('[cron] Generating daily briefing...');
  try {
    const briefing = await generateBriefing();
    console.log(`[cron] Briefing generated: ${briefing.id}`);
  } catch (err) {
    console.error('[cron] Briefing generation error:', err.message);
  }
});

// ─── Start ─────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3001;

if (require.main === module) {
  app.listen(PORT, '127.0.0.1', () => {
    console.log(`\nScout running on http://127.0.0.1:${PORT}`);
    console.log('Scheduled: RSS every hour | Enrichment every 2h | Briefing at 7:45 AM\n');
  });
}

module.exports = app;
