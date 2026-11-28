import type { DataResult } from "./types";

export function unavailable<T>(source: string, reason: string): DataResult<T> {
  return { status: "unavailable", source, data: null, asOf: null, retrievedAt: null, adjustmentMethod: null, notes: [reason] };
}

export function adjustedReturn(first: number | null, last: number | null, method: string | null): number | null {
  if (method !== "split-adjusted" || first === null || last === null || !Number.isFinite(first) || !Number.isFinite(last) || first <= 0 || last <= 0) return null;
  const value = (last / first - 1) * 100;
  return Number.isFinite(value) ? value : null;
}

export function markStale<T>(result: DataResult<T>, now: number, maxAgeMs: number): DataResult<T> {
  const dated = result.asOf ? Date.parse(result.asOf) : NaN;
  if ((result.status === "ok" || result.status === "delayed") && Number.isFinite(dated) && now - dated > maxAgeMs) return { ...result, status: "stale" };
  return result;
}

export function convertUsd(amount: number, kesPerUsd: DataResult<number> | null): number | null {
  if (!kesPerUsd || kesPerUsd.status !== "ok" || !kesPerUsd.asOf || !Number.isFinite(Date.parse(kesPerUsd.asOf)) || kesPerUsd.data === null || kesPerUsd.data <= 0) return null;
  const value = amount * kesPerUsd.data;
  return Number.isFinite(value) ? value : null;
}
