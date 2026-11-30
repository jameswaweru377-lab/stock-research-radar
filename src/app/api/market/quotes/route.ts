import { privateEnabled } from "@/lib/private-session";
import { NextResponse } from "next/server";
import { getAlpacaSnapshots, parseMarketSymbols } from "@/lib/market/alpaca";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const symbols = parseMarketSymbols(url.searchParams.get("symbols"));
  if (!symbols) return NextResponse.json({ status: "error", reason: "Provide 1–30 valid comma-separated stock symbols." }, { status: 400 });
  try {
    const snapshots = await getAlpacaSnapshots(symbols);
    // Enriched market observations are personal-use only; the private proxy authorizes the owner.
    const quotes = privateEnabled() ? snapshots : Object.fromEntries(Object.entries(snapshots).map(([symbol,quote])=>{
      const {marketEvidence,...existingQuote}=quote; void marketEvidence;
      return [symbol,existingQuote];
    }));
    return NextResponse.json({
      status: "ok", source: "Alpaca IEX", feed: "IEX",
      retrievedAt: new Date().toISOString(), quotes,
      notes: ["IEX is a single-exchange feed, not consolidated US market coverage.", "The displayed price is the latest eligible IEX trade and may be unchanged when no new IEX trade occurs."],
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    return NextResponse.json({
      status: "unavailable", reason: error instanceof Error ? error.message : "Market data request failed.",
    }, { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } });
  }
}
