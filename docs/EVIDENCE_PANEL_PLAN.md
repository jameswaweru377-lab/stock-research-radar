# Evidence panel plan (design only)
No UI implementation, flags, orders, deployment or merge. Preserve PR #157's unvalidated pattern summary and no directional action/confidence wording.

## Chart: Before you buy
Educational risk context, not a recommendation. Show only flags and endpoints that replicate in the single 2024–2025 B/C/F confirmation, using the original 36-test correction. Until then keep the panel unavailable. Display on/off/unavailable, observation timestamp, horizon, paired-day difference and corrected CI, sample counts, period and gross/net distinction. Never imply absent risk means safe.
- B: price >2 intraday ATR above session VWAP. Development observed forward differences −0.035%, −0.067%, −0.12% at 15/30/60 minutes (user-supplied development results). Show only confirmed horizons.
- C: first 15 minutes. Development MAE difference +0.35–0.47 percentage points. Explain larger downside excursion rather than lower return.
- F: >3% decline over 30 minutes. Development MAE +0.6–1.0 points; returns bounced. Explain volatility/downside excursion, not a prediction of continued decline.
- A not retained; D/E untested. No labels or fallback scoring for these. Missing data means unavailable.
- No claims of net advantage from risk comparisons; sampled spreads are estimates, not executable fills. Include data feed and delay.

## Market movers: In play today
Rank by first-five-minute volume relative to prior 14-session same-window mean, after the opening range closes; show ratio, range high/low, gap relative to prior split-adjusted close, distance from session VWAP and confirmed risk observations. Display timestamp/feed, missing data and early close handling. No direction or forecast labels, no points or confidence. Make sorting transparent; ranking is activity, not trade merit. Keep disabled until separately authorized.

## Momentum Radar
Relabel stages as observations (e.g. volume expansion observed, range boundary approached, range crossed, pullback observed). No action verbs, confidence claims, implied probabilities or performance promises. Preserve existing logic, WAIT/bias text and PR #157 safety wording. Review markers, notifications, exports and paper monitor for consistency.

## Acceptance
Evidence rows must match the frozen confirmation report including failures, units, intervals and sample sizes. Failed endpoints never surface as validated. Test missing inputs and stale timestamps. No production code or flags in this PR work. Reserved 2027 period untouched.
