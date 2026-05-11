#!/usr/bin/env node
// Seeds starter personas and feed sources into scout_db
// Usage: node scripts/seed.js

require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const personas = [
  // ── Individuals ───────────────────────────────────────────────────────────
  {
    name: 'Elon Musk',
    handle: '@elonmusk',
    role: 'ceo',
    persona_type: 'individual',
    bio: 'CEO of Tesla, SpaceX, xAI. Frequent market-moving statements.',
    sectors: ['ev', 'space', 'ai', 'social_media', 'crypto'],
    sources: ['twitter', 'sec_filing'],
  },
  {
    name: 'Cathie Wood',
    handle: '@CathieDWood',
    role: 'fund_manager',
    persona_type: 'individual',
    bio: 'CEO of ARK Invest. Focus on disruptive innovation.',
    sectors: ['tech', 'innovation', 'biotech', 'ev', 'ai'],
    sources: ['twitter', 'sec_filing', 'blog'],
  },
  {
    name: 'Michael Burry',
    handle: '@michaeljburry',
    role: 'investor',
    persona_type: 'individual',
    bio: 'Founder of Scion Asset Management. Contrarian macro investor. Famous for Big Short.',
    sectors: ['macro', 'value', 'contrarian'],
    sources: ['twitter', 'sec_filing'],
  },
  {
    name: 'Peter Steinberger',
    handle: '@steipete',
    role: 'developer_ceo',
    persona_type: 'individual',
    bio: 'CEO of PSPDFKit / Nutrient. Developer voice on AI tooling, dev tools.',
    sectors: ['ai_tooling', 'developer_tools', 'saas'],
    sources: ['twitter', 'blog'],
  },
  {
    name: 'Nancy Pelosi',
    handle: null,
    role: 'politician',
    persona_type: 'individual',
    bio: 'Former Speaker of the House. Stock disclosures tracked via public STOCK Act filings.',
    sectors: ['large_cap', 'tech', 'policy'],
    sources: ['sec_filing', 'public_disclosure'],
  },
  {
    name: 'Keith Gill',
    handle: '@TheRoaringKitty',
    role: 'retail_investor',
    persona_type: 'individual',
    bio: 'DFV. Led GameStop short squeeze. Now watched for meme stock sentiment.',
    sectors: ['meme_stocks', 'retail_sentiment', 'options'],
    sources: ['twitter', 'reddit', 'youtube'],
  },
  {
    name: 'Warren Buffett',
    handle: null,
    role: 'investor',
    persona_type: 'individual',
    bio: 'CEO of Berkshire Hathaway. Value investing icon.',
    sectors: ['value', 'insurance', 'energy', 'large_cap'],
    sources: ['sec_filing', 'berkshire_letters'],
  },
  // ── Organizations & Entities ──────────────────────────────────────────────
  {
    name: 'Federal Reserve',
    handle: null,
    role: 'central_bank',
    persona_type: 'government',
    bio: 'US central bank. FOMC decisions move every market.',
    sectors: ['macro', 'rates', 'monetary_policy'],
    sources: ['press_release', 'rss'],
  },
  {
    name: 'Goldman Sachs Research',
    handle: null,
    role: 'research',
    persona_type: 'analyst_firm',
    bio: 'GS Research. Macro, equity, and credit coverage.',
    sectors: ['macro', 'markets', 'equity'],
    sources: ['rss', 'report'],
  },
  {
    name: 'Bloomberg',
    handle: null,
    role: 'media',
    persona_type: 'media',
    bio: 'Global financial media and data provider.',
    sectors: ['macro', 'markets', 'tech'],
    sources: ['rss'],
  },
  {
    name: 'ARK Invest',
    handle: '@ARKInvest',
    role: 'fund',
    persona_type: 'analyst_firm',
    bio: 'Active ETF manager focused on disruptive innovation. Daily trade disclosures.',
    sectors: ['tech', 'innovation', 'ev', 'ai'],
    sources: ['twitter', 'sec_filing', 'rss'],
  },
  {
    name: 'NAR',
    handle: null,
    role: 'trade_association',
    persona_type: 'organization',
    bio: 'National Association of Realtors. Leading indicator for housing market.',
    sectors: ['housing'],
    sources: ['rss', 'press_release'],
  },
  {
    name: 'Zillow Research',
    handle: null,
    role: 'research',
    persona_type: 'organization',
    bio: 'Zillow Group housing market research and data.',
    sectors: ['housing'],
    sources: ['rss'],
  },
];

const feeds = [
  // ── Tech ──────────────────────────────────────────────────────────────────
  {
    name: 'TechCrunch',
    type: 'rss',
    url: 'https://techcrunch.com/feed/',
    category: 'tech',
  },
  {
    name: 'Hacker News',
    type: 'rss',
    url: 'https://hnrss.org/frontpage',
    category: 'tech',
  },
  {
    name: 'The Verge',
    type: 'rss',
    url: 'https://www.theverge.com/rss/index.xml',
    category: 'tech',
  },
  {
    name: 'Ars Technica',
    type: 'rss',
    url: 'https://feeds.arstechnica.com/arstechnica/index',
    category: 'tech',
  },
  // ── Macro ─────────────────────────────────────────────────────────────────
  {
    name: 'Bloomberg Markets',
    type: 'rss',
    url: 'https://feeds.bloomberg.com/markets/news.rss',
    category: 'macro',
  },
  {
    name: 'Reuters Business',
    type: 'rss',
    url: 'https://feeds.reuters.com/reuters/businessNews',
    category: 'macro',
  },
  {
    name: 'r/investing',
    type: 'rss',
    url: 'https://www.reddit.com/r/investing/.rss',
    category: 'macro',
  },
  {
    name: 'SEC EDGAR Form 4',
    type: 'rss',
    url: 'https://efts.sec.gov/LATEST/search-index?q=%22form+4%22&forms=4',
    category: 'sec_filing',
    fetch_interval_minutes: 240,
  },
  // ── Housing ───────────────────────────────────────────────────────────────
  {
    name: 'Zillow Research',
    type: 'rss',
    url: 'https://www.zillow.com/research/feed/',
    category: 'housing',
  },
  {
    name: 'Freddie Mac Mortgage Rates',
    type: 'rss',
    url: 'https://www.freddiemac.com/feed',
    category: 'housing',
  },
  {
    name: 'NAR News',
    type: 'rss',
    url: 'https://www.nar.realtor/newsroom/feed',
    category: 'housing',
  },
  {
    name: 'FRED Housing Starts',
    type: 'rss',
    url: 'https://fred.stlouisfed.org/graph/fredgraph.rss?id=HOUST',
    category: 'housing',
    fetch_interval_minutes: 1440,
  },
];

async function seed() {
  console.log('Seeding personas...');
  for (const p of personas) {
    const existing = await pool.query('SELECT id FROM personas WHERE name = $1', [p.name]);
    if (existing.rows.length > 0) {
      console.log(`  ⏭  ${p.name} already exists`);
      continue;
    }
    await pool.query(
      `INSERT INTO personas (name, handle, role, bio, persona_type, sectors, sources)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [p.name, p.handle, p.role, p.bio, p.persona_type, p.sectors, p.sources]
    );
    console.log(`  ✅ ${p.name} (${p.persona_type})`);
  }

  console.log('\nSeeding feed sources...');
  for (const f of feeds) {
    const existing = await pool.query('SELECT id FROM feed_sources WHERE url = $1', [f.url]);
    if (existing.rows.length > 0) {
      console.log(`  ⏭  ${f.name} already exists`);
      continue;
    }
    await pool.query(
      `INSERT INTO feed_sources (name, type, url, category, fetch_interval_minutes)
       VALUES ($1, $2, $3, $4, $5)`,
      [f.name, f.type, f.url, f.category, f.fetch_interval_minutes || 60]
    );
    console.log(`  ✅ ${f.name} [${f.category}]`);
  }

  console.log('\nSeed complete.');
  await pool.end();
}

seed().catch(err => {
  console.error(err);
  process.exit(1);
});
