# Production performance verification

## Scope and baseline (21 December 2026)

No new schedules, providers, paid monitoring, external destinations or requests.
The existing production health job runs 54 authenticated HTML requests (18 routes,
three passes), one warm-up outside the SLA, and one market-data probe. The page SLA
remains 2 seconds, the data probe 10 seconds; all existing boolean checks and fail
conditions are unchanged.

Use the report artifacts from the existing health workflow. Before the approved
refactor merges: runs [50735852919](https://github.com/jameswaweru377-lab/stock-research-radar/actions/runs/50735852919),
[50682750524](https://github.com/jameswaweru377-lab/stock-research-radar/actions/runs/50682750524),
and [50655630885](https://github.com/jameswaweru377-lab/stock-research-radar/actions/runs/50655630885).
After the merges: [50829510444](https://github.com/jameswaweru377-lab/stock-research-radar/actions/runs/50829510444).

From these 162 baseline and 54 candidate page samples: median 609 → 465 ms,
average 726 → 541 ms, p95 1,631 → 1,360 ms; page failures 6/162 → 0/54.
Timeouts remain in the sample. These are observational changes (different market
conditions, caches and releases), not an isolated causal speedup or browser render
benchmark. The market probe separately took 6,332 ms versus 886–1,534 ms in the
three earlier runs. The earlier reports do not identify which dependency was slow.

## Compare reports offline

Download the existing `production-health` artifacts without re-running probes.
Use different filenames for each extracted JSONL file.

```sh
node scripts/compare-production-health.mjs before1.jsonl before2.jsonl after.jsonl
```

The script rejects incomplete or duplicate page sets. It reports separate page
average/median/p95, failures and per-route comparisons, warm-up and probe times.
A positive reduction is lower latency; a negative value is slower. It does not
attribute a speedup to a particular commit. Compare similar market sessions and
warm/cold conditions over several scheduled runs.

## Locate a slow market probe

The same authorized fixed probe now supplies only numeric, named `Server-Timing`
metadata alongside its unchanged boolean response. The existing runner records
these durations in the health artifact; unauthorized requests receive none.
The price-agreement deadline is labeled when the existing five-second allowance
expires. All seven checks still run concurrently; the durations overlap and must
not be summed. A slow check is diagnostic, not authorization to bypass it.

For CPU time, request counts, duration and errors, compare the existing Cloudflare
Workers analytics for matched time windows before and after the release. For memory,
use existing Worker analytics/logs only if available; record "not measured" when no
comparable metric exists. Check the existing News usage dashboard and provider
quota counts (attempts, cache hits and reservations) in matched session windows.
These are different metrics from page-response time: do not infer CPU, memory or
API quota reductions from HTML timings. Do not enable paid analytics, log exports,
extra synthetic requests or higher-frequency monitoring.

## Completed-cache memory retention

Completed-value caches opportunistically release expired entries when a caller
reads or writes after the earliest expiry, before evicting live entries. This
keeps every existing per-entry TTL and capacity; it introduces no timers, new
requests, background work or cross-request promises. In an idle isolate, objects
may still be retained until the next cache access or isolate reclamation. Earlier
expired entries could displace a still-valid entry under capacity pressure,
causing unnecessary provider refetches. Regression tests verify the eviction
case. Production heap and quota reductions are not yet measured; compare matched
Cloudflare analytics after deployment rather than treating this as a proven
explanation of the observed memory increase.
