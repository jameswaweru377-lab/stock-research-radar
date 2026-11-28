import { NextResponse } from "next/server";
import { listSecCompanies } from "@/lib/sec/service";
import { researchProfiles } from "@/lib/data/seed";
import { unavailable } from "@/lib/data/quality";
import type { StockSummary } from "@/lib/data/types";

export const dynamic = "force-dynamic";

const resultLimit = 40;

function toSummary(company: { symbol: string; name: string }): StockSummary {
  return {
    symbol: company.symbol,
    name: company.name,
    sector: "Unavailable",
    industry: "Unavailable",
    price: unavailable("Market prices", "No approved quote feed is connected."),
    return1y: unavailable("Market prices", "Comparable split-adjusted historical closes are unavailable."),
  };
}

/**
 * Searches the full SEC company ticker file by symbol or company name — this
 * covers every SEC-registered filer with a ticker, not a hand-picked list.
 * Falls back to the small bundled demo list (clearly labeled) when no
 * SEC_USER_AGENT is configured, so search still returns something in demo mode.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").slice(0, 80).trim();
  const result = await listSecCompanies(query);

  if (result.status === "ok") {
    return NextResponse.json({
      status: "ok",
      source: "SEC company ticker file",
      retrievedAt: result.retrievedAt,
      total: result.total,
      truncated: result.total > resultLimit,
      data: result.companies.slice(0, resultLimit).map(toSummary),
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  }

  const needle = query.toLowerCase();
  const demoMatches = researchProfiles.filter(profile => !needle || profile.symbol.toLowerCase().includes(needle) || profile.name.toLowerCase().includes(needle));
  return NextResponse.json({
    status: "demo",
    source: "Bundled research seed",
    retrievedAt: null,
    total: demoMatches.length,
    truncated: false,
    reason: result.status === "unavailable" ? result.reason : undefined,
    data: demoMatches.slice(0, resultLimit),
  }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
