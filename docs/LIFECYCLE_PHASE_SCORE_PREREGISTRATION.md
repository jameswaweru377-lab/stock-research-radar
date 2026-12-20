# Lifecycle shadow score: pre-registration

Committed on 2026-12-20, before the first shadow score was computed. The rule below stays as written;
results are appended underneath.

- **Rule:** `lifecycle-v1-shadow` (docs/LIFECYCLE_PHASE_SPEC.md, "Shadow score") against the live
  Durable score (v2.2 at registration).
- **Universe:** the companies the daily research snapshot scores (status "researched", live score
  present, not startup), as archived each session. No hand-picked additions or removals.
- **Dates:** forward only, from the first archived shadow session after release for 6 months
  (about 126 sessions). The composite score cannot be backtested honestly with today's evidence
  (docs/PROSPECTIVE_SCORE_VALIDATION.md).
- **Signal timing:** scores from the snapshot built after a session's close; returns from the next
  session's open to the open 20 sessions later, split-adjusted Alpaca IEX daily bars.
- **Benchmark:** SPY over the same window. Measure = stock return minus SPY return.
- **Costs:** 0.10% each way (0.20% round trip) subtracted from every stock return; the test compares
  rankings, so costs apply equally to both scores.
- **Decision rule:** after 6 months and at least 60 sessions with 10 or more scored companies,
  compute each session's Spearman rank correlation between score and 20-session excess return, for
  each score. Adopt the shadow score only if the mean difference (shadow minus live) is above zero
  and its 90% bootstrap interval (sessions resampled in blocks of 20, 10,000 draws) excludes zero.
  Otherwise the phase stays display only. Adoption also needs the owner's approval.
- **Survivorship and missing data:** a company that delists or loses prices during a window is kept
  with its return to the last available open; a missing shadow file for a session drops that session
  for both scores.

## Results

None yet.
