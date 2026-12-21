# Stooq 15-year price store

The owner-only long-history test reads about 960 stocks' daily prices from R2 (`radar-market-listings`,
`history/v1/index.json` and `chunk-NN.json.gz`). The prices come from a Stooq daily CSV downloaded by hand,
for personal research only.

**Price basis.** Stooq prices are split- and dividend-adjusted, so returns from this store include dividends.
Live site returns (Alpaca) are split-adjusted only. Results from the two are labelled and never mixed.

**Building the store.** `scripts/build-history-package.py` checks the CSV and writes the chunks and index:

```
python scripts/build-history-package.py picked-stocks.csv out --downloaded 2026-12-18
```

It drops rows with a missing, non-positive or impossible price (low above open or close, high below them) and
removes, with the reason recorded in `index.json`:
- leveraged and inverse funds;
- stocks with a one-day close more than 4x or under a quarter of the day before (usually a split the file has
  not applied), except moves already checked by hand and found real (`CONFIRMED_REAL` in `quant/history_package.py`);
- stocks already checked by hand and found wrong (`CONFIRMED_BAD`);
- stocks with two different rows for the same date;
- stocks with no bar in the 8 days before the download.

`index.json` also records the download date, the CSV's SHA-256, when it was built and the price basis. The
long-history page shows that line under its results. A store built before December 2026 has none of this and
says so.

**Uploading** (owner, from the `out` folder): upload every chunk first, then `index.json` last, so the page never
reads an index that points at a missing chunk.

```
npx wrangler r2 object put "radar-market-listings/history/v1/chunk-01.json.gz" --file chunk-01.json.gz --remote
npx wrangler r2 object put "radar-market-listings/history/v1/index.json" --file index.json --remote
```

Keep the downloaded CSV. Its SHA-256 in `index.json` shows whether a later copy is the same file.
