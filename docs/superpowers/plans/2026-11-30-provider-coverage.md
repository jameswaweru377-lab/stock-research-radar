# Expanded free-provider evidence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or parallel independent tasks with integrated verification.

**Goal:** Expand relevant free SEC, Alpaca and Finnhub evidence without changing quotas or AI usage.
**Architecture:** Extend typed normalization and existing private server adapters, keep score and evidence separate, and integrate into existing shortlist/detail/coverage views.
**Tech Stack:** Next.js, TypeScript, Vitest, existing SEC/Alpaca/Finnhub REST APIs and policy gates.
**Spec:** docs/superpowers/specs/2026-11-30-provider-coverage-design.md

## Global constraints
No subscriptions/billing, data scraping, extra AI calls or new high-frequency jobs. Preserve provenance, current market session accuracy, privacy, guardrails and score weights. All changes in one feature branch/PR. No live data claims without verification.

## Review focus
- No look-ahead: financial filing date/price timestamps must precede retrieval.
- Unknown, unavailable, non-USD and incompatible periods never become zero or misleading ratios.
- Provider failure, invalid identity, shared permit exhaustion and disabled private site cannot trigger uncontrolled retries or disclosure.
- Market quote fields cannot substitute stale or mismatched IEX/SIP, full-day or extended-hours observations.
- New evidence must not automatically boost shortlist scores or infer future returns.

## Tasks
- [ ] SEC: test then extend normalized reported facts, safe ratios/quality evidence and source-linked ownership/disclosures. Cover periodic/instant/matched units, missing and conflicting data.
- [ ] Alpaca: test then extend existing normalized snapshot, bid/ask, liquidity, volume/VWAP/trade count and history capabilities; bounded explicit corporate actions where permitted. Preserve existing quote contract and session checks.
- [ ] Finnhub: test then extend private on-demand evidence to documented relevant endpoint categories, with existing quota/caching, endpoint-level availability and provenance. Do not call premium data or score with analyst sentiment.
- [ ] Integrate data coverage inventory, evidence details on shortlist/stock detail, and existing risk review gates. Validate known vs unknown states. Keep visual changes scoped.
- [ ] Run targeted RED/GREEN tests then full npm typecheck, lint, unit suite and build; check Python tests as available. Independently review diff, commit, push feature branch and open one PR, verify CI. Follow approved release policy and report exact production status.
