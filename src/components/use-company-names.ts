"use client";
import { useEffect, useState } from "react";

export type SavedCompany = { name: string; sector: string | null };
const saved = new Map<string, SavedCompany>();
/** Company names and sectors from the saved daily listings, kept for the visit. */
export function useCompanyNames(symbols: readonly string[]): Record<string, SavedCompany> {
  const key = [...new Set(symbols)].slice(0, 30).join(",");
  const [, redraw] = useState(0);
  useEffect(() => {
    const missing = key ? key.split(",").filter(symbol => !saved.has(symbol)) : [];
    if (!missing.length) return;
    const controller = new AbortController();
    void fetch("/api/market/display-quotes?symbols=" + encodeURIComponent(missing.join(",")), { signal: controller.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then((data: { companies?: Record<string, SavedCompany> } | null) => {
        if (controller.signal.aborted || !data?.companies) return;
        for (const [symbol, company] of Object.entries(data.companies)) if (typeof company?.name === "string") saved.set(symbol, company);
        redraw(n => n + 1);
      }).catch(() => {});
    return () => controller.abort();
  }, [key]);
  return Object.fromEntries(key.split(",").flatMap(symbol => saved.has(symbol) ? [[symbol, saved.get(symbol)!]] : []));
}
