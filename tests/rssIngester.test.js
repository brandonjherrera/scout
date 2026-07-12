'use strict';

const mockParseURL = jest.fn();

jest.mock('rss-parser', () => jest.fn().mockImplementation(() => ({
  parseURL: mockParseURL,
})));

jest.mock('../src/config/database', () => ({
  query: jest.fn(),
  on: jest.fn(),
}));

const pool = require('../src/config/database');
const { ingestRssFeeds } = require('../src/services/rssIngester');

describe('ingestRssFeeds dedupe behavior', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('only selects feeds whose fetch interval is due', async () => {
    pool.query.mockResolvedValue({ rows: [] });

    await ingestRssFeeds();

    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('COALESCE(fetch_interval_minutes, 60)')
    );
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('last_fetched_at <= NOW()')
    );
  });

  it('skips exact URL duplicates before title similarity checks', async () => {
    mockParseURL.mockResolvedValue({
      items: [{ title: 'Same story, slightly different title', link: 'https://example.com/a' }],
    });

    pool.query.mockImplementation(async (sql) => {
      if (sql.includes('FROM feed_sources')) {
        return { rows: [{ id: 'feed-1', name: 'Example', url: 'https://feed.example/rss' }] };
      }
      if (sql.includes('WHERE source_url = $1')) {
        return { rows: [{ id: 'signal-1' }] };
      }
      return { rows: [] };
    });

    const result = await ingestRssFeeds();

    expect(result.totalInserted).toBe(0);
    expect(pool.query).not.toHaveBeenCalledWith(
      expect.stringContaining('SIMILARITY'),
      expect.any(Array)
    );
    expect(pool.query).not.toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO signals'),
      expect.any(Array)
    );
  });

  it('does not increment source_count for a duplicate corroborating source', async () => {
    mockParseURL.mockResolvedValue({
      items: [{ title: 'Similar market story', link: 'https://example.com/source' }],
    });

    pool.query.mockImplementation(async (sql) => {
      if (sql.includes('FROM feed_sources')) {
        return { rows: [{ id: 'feed-1', name: 'Example', url: 'https://feed.example/rss' }] };
      }
      if (sql.includes('WHERE source_url = $1')) {
        return { rows: [] };
      }
      if (sql.includes('SIMILARITY')) {
        return {
          rows: [{
            id: 'signal-1',
            source_count: 2,
            corroborating_sources: [{ name: 'Example', url: 'https://example.com/source' }],
          }],
        };
      }
      return { rows: [] };
    });

    const result = await ingestRssFeeds();

    expect(result.totalInserted).toBe(0);
    expect(pool.query).not.toHaveBeenCalledWith(
      expect.stringContaining('SET source_count = source_count + 1'),
      expect.any(Array)
    );
  });

  it('increments source_count only for a new corroborating source', async () => {
    mockParseURL.mockResolvedValue({
      items: [{ title: 'Similar market story', link: 'https://example.com/new-source' }],
    });

    pool.query.mockImplementation(async (sql) => {
      if (sql.includes('FROM feed_sources')) {
        return { rows: [{ id: 'feed-1', name: 'Example', url: 'https://feed.example/rss' }] };
      }
      if (sql.includes('WHERE source_url = $1')) {
        return { rows: [] };
      }
      if (sql.includes('SIMILARITY')) {
        return {
          rows: [{
            id: 'signal-1',
            source_count: 1,
            corroborating_sources: [{ name: 'Other', url: 'https://example.com/other' }],
          }],
        };
      }
      return { rows: [] };
    });

    await ingestRssFeeds();

    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('SET source_count = source_count + 1'),
      [
        JSON.stringify([
          { name: 'Other', url: 'https://example.com/other' },
          { name: 'Example', url: 'https://example.com/new-source' },
        ]),
        'signal-1',
      ]
    );
  });
});
