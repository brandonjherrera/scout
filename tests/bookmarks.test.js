'use strict';

const { isTwitterExporterFormat, normalizeTwitterBookmarks } = require('../src/services/bookmarkIngester');

const twitterExport = {
  tweets: [
    {
      id_str: '1234567890',
      full_text: 'Fed signals rate cut ahead of summer. Markets rally hard. $SPY $TLT looking interesting here.',
      user: { screen_name: 'marketwatcher', name: 'Market Watcher' },
      created_at: 'Mon Jan 06 14:00:00 +0000 2025',
      favorite_count: 420,
      retweet_count: 88,
      entities: { urls: [{ expanded_url: 'https://bloomberg.com/article/123' }] },
    },
    {
      id_str: '9876543210',
      full_text: 'Housing starts drop 8% MoM. Worst print since 2020.',
      user: { screen_name: 'housingdata', name: 'Housing Data' },
      created_at: 'Tue Jan 07 09:30:00 +0000 2025',
      favorite_count: 120,
      retweet_count: 34,
      entities: { urls: [] },
    },
  ],
};

describe('isTwitterExporterFormat', () => {
  it('detects twitter-web-exporter payload', () => {
    expect(isTwitterExporterFormat(twitterExport)).toBe(true);
  });

  it('rejects simple array format', () => {
    expect(isTwitterExporterFormat([{ url: 'https://example.com', title: 'test' }])).toBe(false);
  });

  it('rejects null and primitives', () => {
    expect(isTwitterExporterFormat(null)).toBe(false);
    expect(isTwitterExporterFormat('string')).toBe(false);
    expect(isTwitterExporterFormat(42)).toBe(false);
  });
});

describe('normalizeTwitterBookmarks', () => {
  const normalized = normalizeTwitterBookmarks(twitterExport);

  it('produces correct source_url', () => {
    expect(normalized[0].source_url).toBe('https://x.com/marketwatcher/status/1234567890');
  });

  it('truncates title to 100 chars', () => {
    expect(normalized[0].title.length).toBeLessThanOrEqual(100);
  });

  it('preserves full_text as raw_content', () => {
    expect(normalized[0].raw_content).toBe(twitterExport.tweets[0].full_text);
  });

  it('sets platform to x in metadata', () => {
    expect(normalized[0].metadata.platform).toBe('x');
    expect(normalized[0].metadata.author).toBe('marketwatcher');
    expect(normalized[0].metadata.likes).toBe(420);
    expect(normalized[0].metadata.retweets).toBe(88);
  });

  it('parses created_at as a Date', () => {
    expect(normalized[0].published_at).toBeInstanceOf(Date);
    expect(isNaN(normalized[0].published_at.getTime())).toBe(false);
  });

  it('handles tweet with no urls gracefully', () => {
    expect(normalized[1].metadata.expanded_url).toBeNull();
  });
});
