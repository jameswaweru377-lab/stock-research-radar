# Monitoring and Validation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Deliver the five remaining website improvements as far as legitimate zero-cost services allow.

**Architecture:** Independent bounded data, browser-monitoring and audit modules. Existing Next.js/Vercel/Supabase project, no live trading and no unapproved external permissions.

**Tech Stack:** TypeScript, Next.js 16, React 19, Vitest, existing Python engine, SEC and Alpaca IEX.

**Spec:** docs/superpowers/specs/2026-11-29-monitoring-and-validation.md

## Global constraints
Use the existing project and design. No native mobile app, subscriptions, paid API, arbitrary user-triggered wide scanning, credentials in Git, fake evidence or trading.

## Review focus
Check duplicate and stale provider data, ambiguous security identity, invalid/unknown calendar responses, hidden page/in-flight polling, unauthorized push and model availability, empty or malformed score records. All workstreams must demonstrate targeted failing tests then green tests.

## Tasks
- [x] Bounded rotation service, market discovery API and page; test deterministic cohort, limits, missing/unaligned bars, stale session.
- [x] Expected earnings calendar adapter, source-specific UI and API; test opt-in, blocked key, bounded CSV/schema/invalid dates, missing coverage.
- [x] Material monitoring API and opt-in visible-client UI, with capped news coverage and under-review handling; test timer/hidden/failure/stale cases.
- [x] AI and push device diagnostics; test no implicit model download, strict evidence output, no unauthorized delivery, honest readiness.
- [x] Prospective audit coverage and maturity UI; test zero/invalid/delayed observations, counts and no validated claim.
- [x] Navigation and schedule integration (Hobby daily only), report docs and environment opt-in. Local verification: 499 TypeScript/React tests, 103 Python tests, typecheck, lint and production build passed.
- [ ] Publish exact tested tree, pass GitHub CI, merge and confirm production.
