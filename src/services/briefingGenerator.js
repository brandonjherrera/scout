const pool = require('../config/database');

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
// HARD RULE: google/gemini-2.5-flash is excluded from all Scout automation — confirmed MCP tool-call failures
const MODEL = 'openai/gpt-5.4-mini';

async function generateBriefing(targetDate = null) {
  const date = targetDate || new Date().toISOString().split('T')[0];

  const signalsResult = await pool.query(
    `SELECT id, title, summary, category, sentiment, confidence_score,
            tickers, sectors, source_type, source_count, published_at
     FROM signals
     WHERE DATE(ingested_at) = $1
       AND summary IS NOT NULL
     ORDER BY confidence_score DESC NULLS LAST, source_count DESC, ingested_at DESC
     LIMIT 100`,
    [date]
  );

  const signals = signalsResult.rows;
  if (!signals.length) {
    throw new Error(`No enriched signals found for ${date}. Run enrichment first.`);
  }

  const personaResult = await pool.query(
    `SELECT pe.name, pe.handle, s.title, s.sentiment, s.persona_role
     FROM signals s
     JOIN personas pe ON s.persona_id = pe.id
     WHERE DATE(s.ingested_at) = $1
     ORDER BY s.confidence_score DESC NULLS LAST
     LIMIT 5`,
    [date]
  );

  const tickerResult = await pool.query(
    `SELECT ticker, COUNT(*) AS count
     FROM signals, UNNEST(tickers) AS ticker
     WHERE DATE(ingested_at) = $1 AND tickers IS NOT NULL
     GROUP BY ticker
     ORDER BY count DESC
     LIMIT 10`,
    [date]
  );

  const predictionsResult = await pool.query(
    `SELECT pr.claim, pr.direction, pr.tickers, pr.timeframe, pe.name AS persona_name, pr.outcome
     FROM predictions pr
     LEFT JOIN personas pe ON pr.persona_id = pe.id
     WHERE pr.outcome = 'pending'
       AND pr.predicted_at <= NOW()
     ORDER BY pr.predicted_at ASC
     LIMIT 5`
  );

  const topSignals = signals.slice(0, 15);
  const signalSummary = topSignals.map((s, i) => {
    const convergence = s.source_count > 1 ? ` [+${s.source_count - 1} sources]` : '';
    return `${i + 1}. [${(s.sentiment || 'neutral').toUpperCase()}]${convergence} ${s.title || '(untitled)'}: ${s.summary}`;
  }).join('\n');

  const personaActivity = personaResult.rows.length
    ? personaResult.rows.map(p => {
        const role = p.persona_role ? ` (${p.persona_role})` : '';
        return `• ${p.name}${role}: ${p.title}`;
      }).join('\n')
    : '• No persona signals today';

  const trendingTickers = tickerResult.rows.length
    ? tickerResult.rows.map(t => `${t.ticker} (${t.count})`).join(' | ')
    : 'No ticker data';

  const pendingPredictions = predictionsResult.rows.length
    ? predictionsResult.rows.map(p =>
        `• ${p.persona_name || 'Unknown'}: "${p.claim.slice(0, 80)}..."`
      ).join('\n')
    : '• No pending predictions';

  const dateFormatted = new Date(date).toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  });

  const prompt = `You are writing a daily intelligence briefing for a personal investor.

Today is ${dateFormatted}.

Here are today's top signals (signals with [+N sources] are corroborated by multiple outlets):
${signalSummary}

Persona activity:
${personaActivity}

Trending tickers: ${trendingTickers}

Pending predictions:
${pendingPredictions}

Write a concise daily briefing in this EXACT format (use real emoji, keep it tight):

📡 Scout — ${dateFormatted}

🔥 TOP SIGNALS (last 24h)
[list the 3 most important signals, each on one line with sentiment tag. Call out convergence explicitly.]

👤 PERSONA WATCH
[2-3 bullet points on notable persona activity]

📈 TRENDING TICKERS
[ticker list with mention counts]

📋 PENDING PREDICTIONS
[list pending predictions]

💡 INSIGHT
[2-3 sentences on the most notable pattern or convergence in today's signals]

Keep it under 400 words. Be specific and direct — no filler.`;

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
      max_tokens: 800,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`OpenRouter error ${response.status}: ${body}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content || '';
  if (!content) throw new Error('OpenRouter returned empty content');

  const signalIds = signals.map(s => s.id);
  const result = await pool.query(
    `INSERT INTO briefings (date, type, content, signal_ids)
     VALUES ($1, 'daily', $2, $3)
     ON CONFLICT DO NOTHING
     RETURNING *`,
    [date, content, signalIds]
  );

  let briefing;
  if (!result.rows.length) {
    const update = await pool.query(
      `UPDATE briefings SET content = $1, signal_ids = $2, created_at = NOW()
       WHERE date = $3 AND type = 'daily'
       RETURNING *`,
      [content, signalIds, date]
    );
    briefing = update.rows[0];
  } else {
    briefing = result.rows[0];
  }

  return briefing;
}

module.exports = { generateBriefing };
