const Parser = require('rss-parser');
const pool = require('../config/database');

const parser = new Parser({ timeout: 10000 });

function hasCorroboratingSource(sources, feedName, sourceUrl) {
  return sources.some(source => {
    if (sourceUrl && source.url === sourceUrl) return true;
    return !sourceUrl && source.name === feedName;
  });
}

async function ingestRssFeeds() {
  const feedsResult = await pool.query(
    `SELECT * FROM feed_sources
     WHERE enabled = true
       AND type = 'rss'
       AND (
         last_fetched_at IS NULL
         OR last_fetched_at <= NOW() - (COALESCE(fetch_interval_minutes, 60) * INTERVAL '1 minute')
       )`
  );

  let totalInserted = 0;
  const errors = [];

  for (const feed of feedsResult.rows) {
    try {
      const feedData = await parser.parseURL(feed.url);
      let inserted = 0;

      for (const item of (feedData.items || [])) {
        const title = (item.title || '').trim();
        const sourceUrl = item.link || '';
        const rawContent = item.contentSnippet || item.summary || item.content || '';
        const publishedAt = item.pubDate ? new Date(item.pubDate) : null;

        if (!title && !sourceUrl) continue;

        // Exact URL dedupe must happen before fuzzy title corroboration.
        if (sourceUrl) {
          const urlExists = await pool.query(
            'SELECT id FROM signals WHERE source_url = $1',
            [sourceUrl]
          );
          if (urlExists.rows.length) continue;
        }

        // Title-based deduplication using pg_trgm similarity over last 6 hours
        if (title) {
          const similar = await pool.query(
            `SELECT id, source_count, corroborating_sources
             FROM signals
             WHERE ingested_at >= NOW() - INTERVAL '6 hours'
               AND source_type = 'rss'
               AND SIMILARITY(title, $1) > 0.6
             ORDER BY ingested_at DESC
             LIMIT 1`,
            [title]
          );

          if (similar.rows.length) {
            const existing = similar.rows[0];
            const sources = Array.isArray(existing.corroborating_sources)
              ? existing.corroborating_sources
              : [];
            if (hasCorroboratingSource(sources, feed.name, sourceUrl)) {
              continue;
            }
            sources.push({ name: feed.name, url: sourceUrl });

            await pool.query(
              `UPDATE signals
               SET source_count = source_count + 1,
                   corroborating_sources = $1
               WHERE id = $2`,
              [JSON.stringify(sources), existing.id]
            );
            console.log(`[rss] Corroborating signal found for: ${title.slice(0, 60)}`);
            continue;
          }
        }

        await pool.query(
          `INSERT INTO signals (source_type, source_url, title, raw_content, published_at, metadata)
           VALUES ('rss', $1, $2, $3, $4, $5)`,
          [sourceUrl, title, rawContent, publishedAt, { feed: feed.name, feed_id: feed.id }]
        );
        inserted++;
      }

      await pool.query(
        'UPDATE feed_sources SET last_fetched_at = NOW() WHERE id = $1',
        [feed.id]
      );

      totalInserted += inserted;
      console.log(`[rss] ${feed.name}: ${inserted} new signals`);
    } catch (err) {
      console.error(`[rss] Error fetching ${feed.name}: ${err.message}`);
      errors.push({ feed: feed.name, error: err.message });
    }
  }

  return { totalInserted, errors };
}

module.exports = { ingestRssFeeds, hasCorroboratingSource };
