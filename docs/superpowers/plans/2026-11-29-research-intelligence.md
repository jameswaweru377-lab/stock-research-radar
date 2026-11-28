# Research Intelligence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax.

**Goal:** improve self-operated research, coverage, explainability and validation without changing core UI or spending money.
**Architecture:** bounded feeds and pure technical, peer, alert and analyst functions; integrate into the existing Next.js dashboard and company detail, retain independent risk gates and Python research validation.
**Tech Stack:** Next.js/TypeScript, Vitest, Python standard library, existing authorized Alpaca IEX/SEC infrastructure.
**Spec:** docs/superpowers/specs/2026-11-29-research-intelligence.md

## Global constraints
No billed service, no public trade execution, no secret exposure, no fabricated data, no individualized buy alerts, not a full-market scanner. Data must be validated and dated; keep original theme and user watchlist.
## Review focus
Stale/mismatched histories, no usable financial ratios, partial news group availability, unverifiable peer sample, model hallucination, fee/FX unknown, chronological data leakage.

## Tasks
- [ ] Technicals: add indicator tests first; implement typed derived technicals from validated bars; cap computations, display content with provenance.
- [ ] Sector: add matched-peer and risk tests; compute sample context, do not relabel market-wide; expose as evidence and comparison with source dates.
- [ ] Analyst: test grounded structured deterministic output and model disabled/fail-closed; provide optional local-only LLM analysis adapter, never auto invoke hosted inference; render in company detail.
- [ ] Validation: test walk-forward price-rule with known fixtures and costs; implement reproducible evaluation and label source limitations. Run authorized data evidence if available.
- [ ] Alerts: test changes, dedupe, consent and stale observation behavior; add local research alert area and nontrade wording.
- [ ] Universe/budget: test enlarged seed and bounded provider batches; integrate aggregates and KSh cost calculator with explicit user assumptions. Retain existing no-trading policy.
- [ ] Integration: run whole test suite, Python tests, typecheck, lint, build; review resulting diff and actual deployment. Preserve recovery patch if GitHub authentication remains unavailable.
