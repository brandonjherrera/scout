'use strict';

jest.mock('../src/config/database', () => ({
  query: jest.fn(),
  on: jest.fn(),
}));

const pool = require('../src/config/database');
const { generateBriefing } = require('../src/services/briefingGenerator');

describe('generateBriefing prompt contract', () => {
  const originalApiKey = process.env.OPENROUTER_API_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.OPENROUTER_API_KEY = 'test-key';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'Briefing content' } }],
      }),
    });
  });

  afterAll(() => {
    process.env.OPENROUTER_API_KEY = originalApiKey;
    delete global.fetch;
  });

  it('labels prediction coverage as pending, not due this week', async () => {
    pool.query.mockImplementation(async (sql) => {
      if (sql.includes('FROM signals') && sql.includes('summary IS NOT NULL')) {
        return {
          rows: [{
            id: 'signal-1',
            title: 'Markets rally',
            summary: 'Investors reacted positively.',
            sentiment: 'bullish',
            source_count: 1,
          }],
        };
      }
      if (sql.includes('FROM signals s')) {
        return { rows: [] };
      }
      if (sql.includes('UNNEST(tickers)')) {
        return { rows: [] };
      }
      if (sql.includes('FROM predictions')) {
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO briefings')) {
        return { rows: [{ id: 'briefing-1' }] };
      }
      return { rows: [] };
    });

    await generateBriefing('2026-07-12');

    const requestBody = JSON.parse(global.fetch.mock.calls[0][1].body);
    const prompt = requestBody.messages[0].content;

    expect(prompt).toContain('📋 PENDING PREDICTIONS');
    expect(prompt).toContain('• No pending predictions');
    expect(prompt).not.toMatch(/due this week/i);
  });
});
