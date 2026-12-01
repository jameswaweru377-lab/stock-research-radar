# Project status

Production: https://stock-research-radar.jameswaweru377.workers.dev/
Repository: jameswaweru377-lab/stock-research-radar

## Market intelligence work status

Last audited: 2026-12-01

These are engineering-completeness estimates, not model accuracy, prediction success or measured reliability.

| Workstream | Estimate | Current state |
|---|---:|---|
| Market Movers | 50% | Working page and authenticated Alpaca market-movers integration; currently ranks provider-returned top-50 candidates per side after asset validation, not a proven full-universe scan. |
| Momentum Radar | 30% | Deterministic engine, tests, private 60-day signal/event storage, token-protected RPCs, authenticated read API and UI integration are implemented; live market-data ingestion and push delivery remain unconnected. |
| Combined market intelligence | 40% | Simple equal-weight planning estimate across the two related workstreams. |

See [MARKET_MOVERS.md](./MARKET_MOVERS.md) and [MOMENTUM_RADAR.md](./MOMENTUM_RADAR.md) for exact implementation state, limitations and next steps.

### Production verification

The authenticated Chrome session was observed on /market-movers on 2026-12-01. The page rendered its navigation and gainers/losers tables, showed a last-completed-session state, and displayed a provider timestamp. This confirms that the Market Movers page rendered in that browser session. It does not prove full-universe coverage, current regular-session freshness, or predictive performance.

The Momentum Radar route and UI are in the main branch. A pure TypeScript momentum assessment module and initial unit tests have now been added. The module is not yet connected to a live feed or page API. Its thresholds are provisional and require historical calibration. The component explicitly reports that the live signal feed is not connected. Do not report the scanner as operational until live backend integration and end-to-end production verification are complete.

Production URL must remain the Cloudflare Worker URL above. Do not use the Vercel URL as the production target.

### Shared principles

- No new paid data providers, subscriptions, free trials, or billing changes without explicit owner approval.
- No fabricated market data, catalysts, coverage or backtest results.
- Keep quantitative detection separate from AI research summaries.
- No automatic live trading. Human review and approval are mandatory.
- Treat missing or stale data as unavailable, not as a positive/negative signal.
- Record exact commits, provider entitlements, coverage limits and deployment evidence when continuing work.

## Model validation

Durable v2.2 uses a separate token-protected prospective score archive. The daily report cron captures genuine observations for eligible completed US sessions only; the archive retains up to 220 captures, with 1, 5, 30, 90 and 180 observed-session outcome windows against SPY. The legacy five-factor-v1 archive remains accessible separately. Neither archive establishes predictive validity. Missing prices or news are not replaced with fabricated observations. Rotated-out scored symbols receive a bounded additional history lookup (up to 12, oldest capture first); other unavailable histories are explicitly counted. Capture coverage is not market-wide scoring. No historical scores are backfilled.

## Historical evaluation

A fixed price-only replay is also available on Strategy Lab without sending data to the private backtest backend. It reports non-overlapping 20-session matched price outcomes for current research profiles when their observed close is above their 50-session mean and their 63-session relative return exceeds SPY. It excludes fees and dividends and suffers from current-universe selection bias.

Strategy Lab supports the existing owner-authorized real-price walk-forward technical strategy evaluation, plus offline reports. It uses split-adjusted IEX daily history, benchmark alignment and modeled costs. It does not validate the Durable composite. A historical Durable backtest requires a survivorship-aware universe, filing availability dates, historical industry peers, contemporaneous news and risk evidence, and historical analyst coverage. Today's fundamentals, ratings and rankings cannot be substituted for those. The prospective archive collects genuine scores for future evaluation instead.

## Existing market monitoring

Alpaca Basic is the no-cost feed baseline: IEX only, not consolidated SIP. Alpaca documents IEX as approximately 2.5% of US equity volume; real-time SIP requires the $99/month Algo Trader Plus plan. The project will not upgrade or subscribe. A current Alpaca asset-directory query returned 14,455 active US-equity assets; an initial name-based common/ordinary filter yielded 3,245 provisional candidates. A 300-symbol IEX latest-bar probe returned all requested symbol keys, but timestamps ranged from 2025-10-01 to 2026-11-30, demonstrating that symbol presence does not guarantee fresh market data. The scanner must enforce session timestamp freshness and report feed coverage. A SIP query through the connected Alpaca connector does not prove that the Cloudflare Worker's server-side credentials have SIP entitlement.

Broad daily market discovery uses eligible US listings and historical data. Detailed research is bounded to baseline and active daily discovery profiles. Intraday monitoring preserves these profiles and adds the largest absolute prior-session movers up to 80 total symbols. IEX five-minute completed bars are checked on a one-minute cache during regular market hours; unavailable evidence withholds rankings and adverse signals trigger review. This is not consolidated real-time market surveillance or a background streaming service. Delayed or historical SIP data cannot establish real-time risk clearance.

## Analyst and earnings data

Source-linked analyst reports are separate from structured consensus. The issuer-specific refresh uses a bounded, cached single-symbol news request for a baseline or current candidate. Consensus, forward P/E, verified target distributions and analyst accuracy remain unavailable without an entitled source; no fictitious rating or score weight is applied.

Earnings estimates use the optional authorized Alpha Vantage daily CSV cache, scoped to baseline research profiles and daily discovery candidates. Issuer announcements remain separate; estimates are not confirmed times. If no key is configured, the optional feed returns unavailable without issuing a request.

## Budget and operations

No new paid provider, subscription, payment method or real-trading capability.
Run npm test, npm run lint, npm run typecheck and npm run build before release.
Apply the additive durable archive migration before deploying the cron change.
