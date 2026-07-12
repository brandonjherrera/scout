'use strict';

jest.mock('../src/config/database', () => ({
  query: jest.fn(),
  on: jest.fn(),
}));

jest.mock('../src/services/rssIngester', () => ({
  ingestRssFeeds: jest.fn(),
}));

jest.mock('../src/services/enrichment', () => ({
  enrichBatch: jest.fn(),
  loadTickerValidation: jest.fn(),
}));

jest.mock('../src/services/briefingGenerator', () => ({
  generateBriefing: jest.fn(),
}));

jest.mock('node-cron', () => ({
  schedule: jest.fn(() => ({ stop: jest.fn() })),
}));

describe('server startup side effects', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not register cron jobs when imported', () => {
    const cron = require('node-cron');

    require('../index');

    expect(cron.schedule).not.toHaveBeenCalled();
  });

  it('registers scheduled jobs explicitly on startup', () => {
    const cron = require('node-cron');
    const { startScheduledJobs } = require('../index');

    const tasks = startScheduledJobs();

    expect(tasks).toHaveLength(3);
    expect(cron.schedule).toHaveBeenCalledTimes(3);
    expect(cron.schedule).toHaveBeenNthCalledWith(1, '0 * * * *', expect.any(Function));
    expect(cron.schedule).toHaveBeenNthCalledWith(2, '0 */2 * * *', expect.any(Function));
    expect(cron.schedule).toHaveBeenNthCalledWith(3, '45 7 * * *', expect.any(Function));
  });
});
