'use strict';

// Mock DB before any module is loaded
jest.mock('../src/config/database', () => ({
  query: jest.fn(async (sql) => {
    // Auth middleware checks api_keys — return a valid row
    if (sql.includes('api_keys')) return { rows: [{ id: 'test-key-id' }] };
    // All other queries return empty
    return { rows: [] };
  }),
  on: jest.fn(),
}));

// Mock fetch — prevents ticker-list HTTP call in enrichment.js from hanging
global.fetch = jest.fn().mockResolvedValue({
  ok: false,
  status: 503,
  text: async () => '',
  json: async () => ({}),
});

const request = require('supertest');
const app = require('../index');

describe('GET /health', () => {
  it('returns 200 with scout service name', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('scout');
    expect(res.body.timestamp).toBeDefined();
  });
});

describe('Auth middleware', () => {
  it('returns 401 when X-Api-Key header is missing', async () => {
    const res = await request(app).get('/api/v1/signals');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/missing/i);
  });

  it('returns 200 for authenticated request', async () => {
    const res = await request(app)
      .get('/api/v1/signals')
      .set('X-Api-Key', 'any-key-db-is-mocked');
    expect(res.status).toBe(200);
  });

  it('returns 404 for unknown routes', async () => {
    const res = await request(app).get('/not-a-real-route');
    expect(res.status).toBe(404);
  });
});
