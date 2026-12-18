"use client";
import { useEffect, useState } from "react";
import type { MarketResearch, PerformanceEvidence } from "../lib/studio/types";

type Reading = { market: MarketResearch; companies: { sector: string; performance: PerformanceEvidence }[] };
/** Loads just the market-regime figures; the full studio snapshot takes over a minute to build. */
export function useMarketRegime() {
  const [result, setResult] = useState<{ snapshot: Reading | null; state: "loading" | "ready" | "unavailable" }>({ snapshot: null, state: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/studio/market", { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        const body = response.ok ? await response.json() : null;
        const ok = body && typeof body === "object" && body.market?.performance && Array.isArray(body.companies);
        if (!controller.signal.aborted) setResult({ snapshot: ok ? body : null, state: ok ? "ready" : "unavailable" });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ snapshot: null, state: "unavailable" }); });
    return () => controller.abort();
  }, []);
  return result;
}
