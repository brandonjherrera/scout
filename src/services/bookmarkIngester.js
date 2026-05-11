// Handles two bookmark formats:
// 1. Our simple format: [{url, title, text, author}]
// 2. twitter-web-exporter: {tweets: [{id_str, full_text, user, created_at, entities}]}

function isTwitterExporterFormat(data) {
  return data !== null && typeof data === 'object' && !Array.isArray(data) && Array.isArray(data.tweets);
}

function normalizeTwitterBookmarks(data) {
  return data.tweets.map(tweet => {
    const screenName = tweet.user?.screen_name || 'unknown';
    const urls = tweet.entities?.urls || [];
    const expandedUrl = urls[0]?.expanded_url || null;

    return {
      source_url: `https://x.com/${screenName}/status/${tweet.id_str}`,
      title: (tweet.full_text || '').slice(0, 100),
      raw_content: tweet.full_text || '',
      published_at: tweet.created_at ? new Date(tweet.created_at) : null,
      metadata: {
        author: screenName,
        display_name: tweet.user?.name,
        platform: 'x',
        likes: tweet.favorite_count || 0,
        retweets: tweet.retweet_count || 0,
        expanded_url: expandedUrl,
      },
    };
  });
}

function normalizeSimpleBookmarks(data) {
  const items = Array.isArray(data) ? data : [data];
  return items.map(b => ({
    source_url: b.url || null,
    title: (b.title || '').slice(0, 100),
    raw_content: b.text || '',
    published_at: null,
    metadata: { author: b.author || null, platform: 'manual' },
  }));
}

async function ingestBookmarks(pool, data) {
  const normalized = isTwitterExporterFormat(data)
    ? normalizeTwitterBookmarks(data)
    : normalizeSimpleBookmarks(data);

  let inserted = 0;
  let skipped = 0;

  for (const bookmark of normalized) {
    if (bookmark.source_url) {
      const exists = await pool.query(
        'SELECT id FROM signals WHERE source_url = $1',
        [bookmark.source_url]
      );
      if (exists.rows.length) { skipped++; continue; }
    }

    await pool.query(
      `INSERT INTO signals (source_type, source_url, title, raw_content, published_at, metadata)
       VALUES ('bookmark', $1, $2, $3, $4, $5)`,
      [bookmark.source_url, bookmark.title, bookmark.raw_content, bookmark.published_at, bookmark.metadata]
    );
    inserted++;
  }

  return { inserted, skipped };
}

module.exports = { ingestBookmarks, isTwitterExporterFormat, normalizeTwitterBookmarks };
