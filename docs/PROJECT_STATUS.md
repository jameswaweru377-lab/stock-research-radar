# Audit remediation and evidence status

Production: https://stock-research-radar.vercel.app/
Repository: jameswaweru377-lab/stock-research-radar

## Model validation

Durable v2.2 uses a separate token-protected prospective score archive. The daily
report cron captures genuine observations for eligible completed US sessions only;
the archive retains up to 220 captures, with 1, 5, 30, 90 and 180 observed-session
outcome windows against SPY. The legacy five-factor-v1 archive remains accessible
separately. Neither archive establishes predictive validity. Missing prices or
news are not replaced with fabricated observations. Rotated-out scored symbols
receive a bounded additional history lookup (up to 12, oldest capture first);
other unavailable histories are explicitly counted. Capture coverage is not
market-wide scoring. No historical scores are backfilled.

## Historical evaluation

A fixed price-only replay is also available on Strategy Lab without sending data to the private backtest backend. It reports non-overlapping 20-session matched price outcomes for current research profiles when their observed close is above its 50-session mean and their 63-session relative return exceeds SPY. It excludes fees and dividends and suffers from current-universe selection bias.

Strategy Lab supports the existing owner-authorized real-price walk-forward
technical strategy evaluation, plus offline reports. It uses split-adjusted IEX
daily history, benchmark alignment and modeled costs. It does not validate the
Durable composite. A historical Durable backtest requires a survivorship-aware
universe, filing availability dates, historical industry peers, contemporaneous
news and risk evidence, and historical analyst coverage. Today's fundamentals,
ratings and rankings cannot be substituted for those. The prospective archive
collects genuine scores for future evaluation instead.

## Market monitoring

Broad daily market discovery uses eligible US listings and historical data.
Detailed research is bounded to baseline and active daily discovery profiles.
Intraday monitoring preserves these profiles and adds the largest absolute
prior-session movers up to 80 total symbols. IEX five-minute completed bars are checked on a
one-minute cache during regular market hours; unavailable evidence withholds
rankings and adverse signals trigger review. This is not consolidated real-time
market surveillance or a background streaming service. Delayed or historical
SIP data cannot establish real-time risk clearance.

## Analyst and earnings data

Source-linked analyst reports are separate from structured consensus. The issuer-specific refresh uses a bounded, cached single-symbol news request for a baseline or current candidate. Consensus,
forward P/E, verified target distributions and analyst accuracy remain unavailable
without an entitled source; no fictitious rating or score weight is applied.

Earnings estimates use the optional authorized Alpha Vantage daily CSV cache,
scoped to baseline research profiles and daily discovery candidates. Issuer
announcements remain separate; estimates are not confirmed times. If no key is
configured, the optional feed returns unavailable without issuing a request.

## Budget and operations

No new paid provider, subscription, payment method or real-trading capability.
Run npm test, npm run lint, npm run typecheck and npm run build before release.
Apply the additive durable archive migration before deploying the cron change.
