# Research Studio Implementation Plan

> **For agentic workers:** execution via parallel independent components and whole-release verification.

**Goal:** Build a concise evidence-backed daily research workspace and automate previously manual data workflows.

**Architecture:** Existing Next.js routes serve bounded market data and SEC/news evidence. Shared StudioSnapshot unifies automatic research and dashboard; Python FastAPI remains research-only. Existing local watchlist and paper ledger remain independent.

**Tech Stack:** Next.js, React, TypeScript, Vitest, Python, Alpaca IEX/news, SEC EDGAR, Vercel, Railway, Supabase.

**Spec:** `docs/superpowers/specs/2026-11-28-research-studio-design.md`

## Global constraints
No paid service or subscription, no live orders or brokerage, no secret values in source, no false live coverage. Preserve source/date/adjustment provenance and mobile accessibility. Strict bounded provider calls and no synthetic market numbers on production pages.

## Review focus
Missing bar periods; stale weekend dates; no meaningful earnings multiple for loss-making companies; material news or unavailable news cannot masquerade as confirmed up-to-date score; offline backtest cannot count as verified performance; report/push fail closed when config absent.

## Tasks
- [ ] Market history, SPY proxy, charts and performance detail, first-year return in screener. Shared `PerformanceEvidence` in `src/lib/studio/types.ts`. Red/green tests of boundary, malformed/partial provider data, missing/short series.
- [ ] Financial evidence and provisional scoring via `FundamentalEvidence`, test annual-period comparability, absent facts, debt, positive/signed earnings and no fabricated PE.
- [ ] Bounded Alpaca news adapter and `NewsEvidence`, tests of material event classification, timestamp/link validation, empty/unavailable, news risk.
- [ ] Dashboard UI in `src/components/studio-dashboard.tsx`, `src/app/page.tsx`, styles, header and dark palette; consume `/api/studio`, render honest data/empty/error state, responsive overview, accessible interaction. Use actual paper ledger state only.
- [ ] Online bounded historical evaluation UI and server route using existing Python engine; test authorized/token/URL and matched histories; no unauthenticated expensive endpoint; preserve offline lab.
- [ ] Automated research digest, alerting plumbing, opt-in foreground or true background only when secure free transport verified. Keep actual automatic report evidence and schedule status clear.
- [ ] Compose and test StudioSnapshot, explicit risk and data-quality gating, provide real sourced dashboard. Run full unit suite, typecheck, lint, build, Python tests, visual QA; merge verified PR to correct main, deploy Vercel, verify live endpoints and desktop/mobile/night mode. Report all unavailable integrations and limits.
