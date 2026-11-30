import { marketSessionOpen } from "./market-session";
import { deriveStudioSnapshot } from "./snapshot-logic";
import type { StudioSnapshot } from "./types";

/** Shortlist rebuild cadence, independent of minute-level news/price risk checks. */
export const STUDIO_REFRESH_MS = 10 * 60_000;
export const STUDIO_RANK_MAX_AGE_MS = 15 * 60_000;

export function studioRefreshSlot(now = Date.now()) {
  return Math.floor(now / STUDIO_REFRESH_MS);
}

export function studioRefreshDue(now: number, lastRequested: number, visible: boolean, pending: boolean) {
  return visible && !pending && now - lastRequested >= STUDIO_REFRESH_MS && marketSessionOpen(new Date(now));
}

/** Cache only successfully retrieved source evidence. Unsupported/incomplete
 * but actually retrieved filings can be cached; a provider outage cannot. */
export function reusableFinancialEvidence(evidence: { retrievedAt: string | null }, now = Date.now()) {
  const stamp = Date.parse(evidence.retrievedAt ?? "");
  return Number.isFinite(stamp) && stamp <= now && now - stamp <= 2 * 86_400_000;
}

/** Rotate the work queue on every ten-minute bucket, so a consistently
 * unavailable issuer or short deadline cannot starve the tail forever. */
export function rotatingEvidenceOrder<T>(items: readonly T[], slot = studioRefreshSlot()): T[] {
  if (!items.length) return [];
  const offset = ((slot % items.length) + items.length) % items.length;
  return [...items.slice(offset), ...items.slice(0, offset)];
}

export function expireStudioRankings(snapshot: StudioSnapshot, now: number): StudioSnapshot {
  const age = now - Date.parse(snapshot.generatedAt);
  if (Number.isFinite(age) && age >= -60_000 && age <= STUDIO_RANK_MAX_AGE_MS) return snapshot;
  if (!snapshot.companies.some(company => company.status === "researched")) return snapshot;
  const companies = snapshot.companies.map(company => company.status === "researched" ? {
    ...company, status: "insufficient" as const, score: null,
    cautions: ["Last research snapshot is stale; ranking withheld until verified refresh.", ...company.cautions]
  } : company);
  return { ...snapshot, ...deriveStudioSnapshot(snapshot.market, companies, snapshot.news, new Date(snapshot.generatedAt)), modelVersion: snapshot.modelVersion, discovery: snapshot.discovery };
}
