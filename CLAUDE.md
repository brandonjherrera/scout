# Scout — Intelligence Pipeline

## What Scout Does

Scout is a personal intelligence pipeline that ingests news, social signals, and expert commentary — enriches it with AI — and delivers a daily briefing.

Named after a talent scout or football scout: **goes out so you don't have to**. Finds what matters before it's obvious to everyone else. Sees the player before they're on anyone's radar.

**Branding duality (for future design):** dog (loyal, fetches, brings things back) and bird messenger (fast, signal-carrier, arrives before anyone else knows). Either can work depending on execution.

---

## Architecture

```
RSS Feeds ─┐
X Bookmarks ─┤─→ rssIngester / bookmarkIngester ─→ signals table
Manual Input ─┘                  ↓
                          enrichment.js (OpenRouter / Gemini 2.5 Flash)
                                 ↓
                          signals.summary / category / sentiment / tickers
                                 ↓
                          briefingGenerator.js (daily briefing at 7:45 AM)
                                 ↓
                          briefings table → API → future UI
```

### Service Responsibilities

| File | Purpose |
|------|---------|
| `src/services/rssIngester.js` | Fetches enabled RSS feeds, deduplicates by title similarity (pg_trgm), inserts new signals |
| `src/services/enrichment.js` | AI enrichment via OpenRouter. Validates tickers against S&P 500 list. Resolves persona attribution. |
| `src/services/briefingGenerator.js` | Pulls today's enriched signals, calls LLM for formatted briefing, stores in DB |
| `src/services/bookmarkIngester.js` | Handles our simple format and raw twitter-web-exporter JSON exports |

### Scheduled Jobs (via node-cron in index.js)
- RSS ingest: every hour (`0 * * * *`)
- Enrichment batch: every 2 hours (`0 */2 * * *`)
- Daily briefing: 7:45 AM (`45 7 * * *`)

---

## Database — `scout_db`

PostgreSQL. Run `npm run migrate` to apply schema.

### Key Tables

**signals** — core content table
- `source_type`: `rss` | `bookmark` | `twitter` | `manual`
- `source_count`: how many outlets have reported the same story (default 1)
- `corroborating_sources`: `[{name, url}]` — additional sources on same story
- `persona_role`: `author` (they said/wrote it) | `subject` (story is about them)
- `category`: see categories below
- `sentiment`: `bullish` | `bearish` | `neutral`

**personas** — tracked figures and entities
- `persona_type`: `individual` | `organization` | `media` | `analyst_firm` | `government`
- `track_record`: JSONB with prediction accuracy stats

**briefings** — daily generated output (unique per date + type)

**feed_sources** — RSS feed configuration, with `enabled` flag and `fetch_interval_minutes`

---

## Signal Categories

```
macro          — Fed, rates, inflation, GDP, broad market
tech           — Software, hardware, AI, dev tools
housing        — Mortgage rates, home sales, starts, inventory
health         — Biotech, pharma, healthcare policy
acquisitions   — M&A, buyouts, mergers
geopolitics    — International relations, sanctions, trade
crypto         — Bitcoin, altcoins, DeFi, regulation
options        — Options flow, unusual activity, derivatives
sector         — Sector-specific rotation, energy, industrials
product_trend  — Consumer product launches, viral trends
```

---

## Persona Types

| Type | Example Personas |
|------|-----------------|
| `individual` | Elon Musk, Cathie Wood, Michael Burry, Warren Buffett |
| `government` | Federal Reserve |
| `analyst_firm` | Goldman Sachs Research, ARK Invest |
| `media` | Bloomberg |
| `organization` | NAR, Zillow Research |

---

## Deduplication

Signals from RSS feeds are deduplicated two ways:
1. **Exact URL match** — skip if `source_url` already exists
2. **Title similarity** — `SIMILARITY(title, $newTitle) > 0.6` over the last 6 hours using `pg_trgm`

When a corroborating signal is found: `source_count` is incremented and the source is appended to `corroborating_sources`. No new row is created.

---

## Ticker Validation

At startup, `enrichment.js` fetches the S&P 500 constituent list from GitHub and saves it to `src/data/tickers.json`. Only tickers in this set survive enrichment. If the fetch fails, validation is skipped (no crash).

---

## Authentication

API key auth via `X-Api-Key` header. Keys are stored as SHA-256 hashes in `api_keys`. All `/api/v1/*` routes require auth. `/health` is public.

To create a key:
```bash
node -e "
  const crypto = require('crypto');
  const key = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  console.log('Key:', key);
  console.log('Hash:', hash);
"
# Then: INSERT INTO api_keys (label, key_hash) VALUES ('personal', '<hash>');
```

---

## API Routes

All routes under `/api/v1/` require `X-Api-Key` header.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check (no auth) |
| GET | `/api/v1/signals` | List signals. Query: `category`, `sentiment`, `ticker`, `source_type`, `limit`, `offset` |
| GET | `/api/v1/signals/:id` | Get single signal |
| PATCH | `/api/v1/signals/:id` | Manual correction (category, sentiment, summary) |
| GET | `/api/v1/personas` | List personas |
| GET | `/api/v1/personas/:id` | Persona + recent signals |
| POST | `/api/v1/personas` | Create persona |
| GET | `/api/v1/predictions` | List predictions. Query: `outcome`, `persona_id` |
| POST | `/api/v1/predictions` | Create prediction |
| PATCH | `/api/v1/predictions/:id/outcome` | Update outcome (correct/incorrect/pending) |
| GET | `/api/v1/briefings` | List briefings |
| GET | `/api/v1/briefings/:date` | Get briefing for date (YYYY-MM-DD) |
| POST | `/api/v1/briefings/generate` | Trigger briefing generation |
| POST | `/api/v1/ingest/bookmarks` | Import bookmarks (simple or twitter-web-exporter format) |
| POST | `/api/v1/ingest/rss` | Manual RSS fetch trigger |
| GET | `/api/v1/feeds` | List feed sources |
| POST | `/api/v1/feeds` | Add feed source |
| PATCH | `/api/v1/feeds/:id` | Update feed (enable/disable, interval) |
| DELETE | `/api/v1/feeds/:id` | Remove feed |

---

## X Bookmark Import

Export bookmarks using [twitter-web-exporter](https://github.com/prinsss/twitter-web-exporter) Chrome extension. POST the raw JSON to `/api/v1/ingest/bookmarks`. The endpoint auto-detects the format by the presence of a `tweets` key.

---

## Environment

```
DATABASE_URL=postgres://localhost:5432/scout_db
OPENROUTER_API_KEY=<your key>
PORT=3001
```

---

## Sprint Status

### Sprint 1 — Foundation (complete)
- [x] Schema: signals, personas, predictions, briefings, feed_sources, api_keys
- [x] RSS ingestion with pg_trgm deduplication
- [x] AI enrichment (Gemini 2.5 Flash via OpenRouter)
- [x] Ticker validation against S&P 500
- [x] Persona attribution (persona_id + persona_role on signals)
- [x] X bookmark import (twitter-web-exporter format)
- [x] Daily briefing generation
- [x] Housing feeds: Zillow, Freddie Mac, NAR, FRED
- [x] Entity personas: Fed, Goldman, Bloomberg, ARK, NAR, Zillow
- [x] REST API with API key auth

### Sprint 2 — UI (next)
Planned: mobile-first morning briefing reader.

**UI/UX principles:**
- **Signal strength is visual, not textual** — bar/heat, not "high confidence"
- **Convergence is prominent** — source_count > 1 signals get visual weight (bold border, icon, count badge)
- **Sentiment at a glance via color** — green/red/grey, not "bullish"/"bearish"/"neutral" labels
- **Category is navigation, not metadata** — sidebar/tab filter, not a badge on every card
- **Briefing is the product** — top-level screen, optimized for mobile morning reading
- **Persona track records are trust signals** — shown inline on persona cards (e.g., "12/15 correct")

### Sprint 3 — Predictions & Alerts (planned)
- Prediction tracking UI
- Email/push delivery of briefings
- pgvector semantic search (migration 002 ready to apply)

---

## Commands

```bash
npm run migrate    # Apply migrations to scout_db
npm run seed       # Seed personas and feed sources
npm start          # Start server on port 3001
npm run dev        # Start with --watch
npm test           # Run Jest test suite
```
