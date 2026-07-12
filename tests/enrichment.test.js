'use strict';

jest.mock('../src/config/database', () => ({
  query: jest.fn(),
  on: jest.fn(),
}));

describe('enrichment startup behavior', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    delete global.fetch;
  });

  it('does not fetch ticker data when imported', () => {
    global.fetch = jest.fn();

    require('../src/services/enrichment');

    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('creates the ticker cache directory before writing loaded tickers', async () => {
    const mkdirSync = jest.fn();
    const writeFileSync = jest.fn();

    jest.doMock('fs', () => ({
      mkdirSync,
      writeFileSync,
    }));

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => 'Symbol,Name\nAAPL,Apple Inc.\nMSFT,Microsoft Corp.\n',
    });

    const { loadTickerValidation } = require('../src/services/enrichment');

    await loadTickerValidation();

    expect(mkdirSync).toHaveBeenCalledWith(
      expect.stringContaining('src/data'),
      { recursive: true }
    );
    expect(writeFileSync).toHaveBeenCalledWith(
      expect.stringContaining('tickers.json'),
      JSON.stringify(['AAPL', 'MSFT'])
    );
  });
});
