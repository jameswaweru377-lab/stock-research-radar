# Auditing the live Ranked selections

This is a **diagnostic**, not a new registered result. It does not rewrite any
pre-registration, historic test, paper ledger, scheduled result, or report card.
A daily Strong and rising list and its old monthly approximation should never
share a validation label. Use a separate archive and rule/implementation version
for each list. Do not reconstruct a late basket from outcomes and call it live.

## Replay the archived picks after costs

Use `python -m quant.live_rank_replay path/to/archive.json`. This reads a local
file and prints a JSON report; it makes no requests, writes no tracked data, and
needs no paid source. `quant/pit_returns.py` is the outcome evaluator. The CLI
stores the archive checksum in the output to make reruns comparable.

Archive fields (see `quant/test_live_rank_replay.py` for a complete synthetic
example):

- `schema_version: 1`, `mode: "archived" | "synthetic"`, `rule_id`,
  `implementation_commit` (source revision), `evaluated_at`, `calendar_source`,
  `price_basis` (USD, adjustment method and anchor), and `benchmark_id` (use SPY’s permanent security ID for a
  SPY comparison; the output identifies the supplied benchmark).
- `sessions`: complete, authoritative US regular-session calendar across every
  month in the replay, with `session`, `open_at`, `close_at`.
- `baskets`: one record per month-end decision, in order. Each has `decision`,
  `captured_at`, immutable archive `source`, and the exact live `holdings` in
  their published order. Each holding is a permanent `security_id` and its
  as-of `dollar_volume` (use null if unavailable). Resolve aliases before
  capture. Use only the final, eligible selections; never refill from a later
  displayed list. Keep provider or commit evidence for the capture timestamp:
  a timestamp declared in JSON alone does not prove that the list existed then.
- `listings`: `security_id`, `first_session`, optional verified
  `last_session`. For outcome accounting only; not a substitute for proving
  historical universe eligibility when selecting candidates.
- `marks`: `security_id`, `session`, `value`, `kind` (open or close),
  `available_at`, and `source`. Use the same USD split-adjusted price basis
  and anchor for entry, exit, SPY and terminal amounts. The comparison excludes
  ordinary dividends; do not mix split-only and total-return series. Do not
  reuse a current ticker’s history for the original issuer.
- Optional `terminal_proceeds`: `security_id`, `effective_at`, `value`,
  `available_at`, `source`. Use verified consideration per share in the stated
  basis; zero is allowed only with evidence of zero proceeds. No payout evidence
  means the return remains unknown. Use decimal strings for prices and volumes.
  All timestamps require an offset and are normalized to UTC; calendar dates
  label New York exchange sessions.

The entry is the first regular open strictly after the selection was captured.
If publishing fell after the first open of the month, the evaluator reports the
delay in exchange sessions; it never backdates entry. The next captured month's
executable open is the exit and the next rebalance print. The last capture
remains unscored until the following capture and its executable open exist.
SPY uses the same timestamps. At each rebalance the target weight is 1/20 for
each selected name; unused slots are cash at zero return (a defined fallback
for this diagnostic, **not** the older Strong and rising test's SPY padding).
Costs are the one-way liquidity-tier rates times absolute pretrade-to-target
weight changes. Verified terminal proceeds become cash; an unknown held return
breaks the linked cost/return path. An incomplete SPY or portfolio period
suppresses aggregate results instead of silently dropping that month.

A valid historical rerun still needs contemporaneous decision captures, the
authoritative calendar, same-basis open marks including SPY, and verified
terminal outcomes. The public price feed alone does not guarantee these.
Synthetic tests verify the calculations, not historical coverage or an edge.
The new method has no automatic verdict or publication. Apply the original
2027 protocol only to its frozen rule version; register a distinct protocol
before claiming prospective evidence for a changed rule.
