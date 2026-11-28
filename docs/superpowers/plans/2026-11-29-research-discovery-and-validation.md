# Research discovery and validation implementation plan
> For agentic workers: execute tested independent tasks in parallel. Use TDD with targeted red/green and verify full suite.

**Goal:** Expand research reach and source evidence, capture future validation and opt-in delivery, add optional local model inference.

**Architecture:** Existing Next.js and Supabase restricted RPCs; official SEC directory and submissions; independent validation and on-device AI. Daily schedule remains bounded; no continuous workers or paid APIs.

**Spec:** docs/superpowers/specs/2026-11-29-research-discovery-and-validation.md

## Constraints
US$0; no live orders; authoritative sources; no fabricated values; explicit permission for push or browser model download; no secrets in source; no PesaTrack; fail closed and transparent coverage.

## Tasks
1. SEC discovery: validated listed directory, bounded query, cache/shared limiter, results page; reject ambiguous symbols, stale and malformed source. Link from nav.
2. SEC reporting: source-backed recent filing items/dates, share count comparison, no estimated future events as confident dates, safe links. Bank context with sector-specific evidenced ratios; no unsupported labels.
3. Prospective score audit: validate capture, immutable storage, matched later sessions, enough observations only for evaluation; no backfill of current scores. Reuse single daily cron and restricted RPC token. Small panel with status and metrics.
4. Research alerts: explicit authenticated opt-in, generic notifications only, bounded schedule and safe endpoints, unsubscribe, privacy/safety tests. Existing archive/inbox remains available.
5. Browser AI: native on-device model only, user-click availability/download, strict schema outputs restricted to existing allowed IDs, caution/question mandatory, no network or ranking. Verify unsupported device, hallucination and failed prompt.
6. Full suite, typecheck, lint, build, check live runtime then promote and sync repository or save verified patch. Document unsupported provider/owner/device and all unverified infrastructure.
