const fs = require('fs');
const path = require('path');
const pool = require('../config/database');

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
// HARD RULE: google/gemini-2.5-flash is excluded from all Scout automation — confirmed MCP tool-call failures
const MODEL = 'openai/gpt-5.4-mini';
const TICKERS_PATH = path.join(__dirname, '../data/tickers.json');

let validTickers = null;

async function loadTickerValidation() {
  try {
    const resp = await fetch(
      'https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv'
    );
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const csv = await resp.text();
    const symbols = new Set(
      csv.split('\n')
        .slice(1)
        .map(line => line.split(',')[0].trim().toUpperCase())
        .filter(s => s && s !== 'SYMBOL')
    );
    validTickers = symbols;
    fs.mkdirSync(path.dirname(TICKERS_PATH), { recursive: true });
    fs.writeFileSync(TICKERS_PATH, JSON.stringify([...symbols]));
    console.log(`[scout] Ticker list loaded: ${symbols.size} symbols`);
  } catch (err) {
    console.warn(`[scout] Ticker validation disabled: ${err.message}`);
  }
}

function buildPrompt(signal) {
  return `Analyze this content and return JSON only. No markdown, no backticks, just raw JSON.

Title: ${signal.title || '(no title)'}
Content: ${(signal.raw_content || '').slice(0, 3000)}

Return exactly this structure:
{
  "summary": "2-3 sentence summary of the key insight or news",
  "category": "one of: macro, tech, housing, health, acquisitions, geopolitics, crypto, options, sector, product_trend",
  "subcategory": "specific topic, e.g. fed_policy, ai_chips, mortgage_rates, retail_sentiment",
  "sentiment": "one of: bullish, bearish, neutral",
  "confidence": 0.85,
  "tickers": ["AAPL"],
  "sectors": ["tech"],
  "tags": ["ai", "earnings"],
  "persona_match": null,
  "persona_role": null
}

Rules:
- tickers: only recognized stock symbols, uppercase. Empty array if none.
- sectors: from: tech, energy, finance, healthcare, consumer, industrials, real_estate, materials, utilities, crypto, macro, housing. Empty array if none.
- sentiment: judge from the content's implied market impact, not tone.
- persona_match: name of a tracked public figure if relevant. null otherwise.
- persona_role: "author" if they wrote/said it, "subject" if the story is about them. null if no persona.
- confidence: your certainty in the category/sentiment classification.`;
}

async function callOpenRouter(prompt) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('OPENROUTER_API_KEY not set');

  const response = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://scout.local',
      'X-Title': 'Scout',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 500,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`OpenRouter error ${response.status}: ${body}`);
  }

  const data = await response.json();
  const text = data.choices?.[0]?.message?.content || '';
  const clean = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

  try {
    return JSON.parse(clean);
  } catch {
    throw new Error(`Failed to parse enrichment JSON: ${clean.slice(0, 200)}`);
  }
}

async function resolvePersona(personaMatch) {
  if (!personaMatch) return null;
  const result = await pool.query(
    `SELECT id FROM personas WHERE name ILIKE $1 OR handle ILIKE $2 LIMIT 1`,
    [`%${personaMatch}%`, `%${personaMatch}%`]
  );
  return result.rows[0]?.id || null;
}

async function enrichSignal(signal) {
  const prompt = buildPrompt(signal);
  const enrichment = await callOpenRouter(prompt);

  const summary = typeof enrichment.summary === 'string' ? enrichment.summary.slice(0, 1000) : null;
  const category = enrichment.category || null;
  const subcategory = enrichment.subcategory || null;
  const sentiment = ['bullish', 'bearish', 'neutral'].includes(enrichment.sentiment)
    ? enrichment.sentiment : null;
  const confidence = typeof enrichment.confidence === 'number'
    ? Math.min(1, Math.max(0, enrichment.confidence)) : null;

  // Validate tickers against known symbol list when available
  const rawTickers = Array.isArray(enrichment.tickers)
    ? enrichment.tickers.filter(t => typeof t === 'string').map(t => t.toUpperCase().slice(0, 10))
    : [];
  const tickers = validTickers
    ? rawTickers.filter(t => validTickers.has(t))
    : rawTickers;

  const sectors = Array.isArray(enrichment.sectors)
    ? enrichment.sectors.filter(s => typeof s === 'string')
    : [];
  const tags = Array.isArray(enrichment.tags)
    ? enrichment.tags.filter(t => typeof t === 'string')
    : [];
  const personaRole = ['author', 'subject'].includes(enrichment.persona_role)
    ? enrichment.persona_role : null;

  const personaId = await resolvePersona(enrichment.persona_match);

  const result = await pool.query(
    `UPDATE signals
     SET summary = $1,
         category = $2,
         subcategory = $3,
         sentiment = $4,
         confidence_score = $5,
         tickers = $6,
         sectors = $7,
         persona_id = $8,
         persona_role = $9
     WHERE id = $10
     RETURNING *`,
    [summary, category, subcategory, sentiment, confidence, tickers, sectors, personaId, personaRole, signal.id]
  );

  for (const tag of tags) {
    await pool.query(
      `INSERT INTO signal_tags (signal_id, tag) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [signal.id, tag]
    ).catch(() => {});
  }

  return result.rows[0];
}

async function enrichBatch(limit = 50) {
  const pending = await pool.query(
    `SELECT * FROM signals
     WHERE summary IS NULL AND raw_content IS NOT NULL
     ORDER BY ingested_at DESC
     LIMIT $1`,
    [limit]
  );

  if (!pending.rows.length) return { message: 'No signals pending enrichment', processed: 0 };

  console.log(`[scout] Enriching ${pending.rows.length} signals...`);

  let enriched = 0;
  const errors = [];

  for (const signal of pending.rows) {
    try {
      await enrichSignal(signal);
      enriched++;
      await new Promise(r => setTimeout(r, 200));
    } catch (err) {
      console.error(`[scout] Enrichment failed for ${signal.id}: ${err.message}`);
      errors.push({ id: signal.id, error: err.message });
    }
  }

  return { processed: pending.rows.length, enriched, errors };
}

module.exports = { enrichSignal, enrichBatch, loadTickerValidation };
