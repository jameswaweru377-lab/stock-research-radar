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
    const feed=Object.values(snapshots)[0]?.marketEvidence?.feed??"IEX";
    const source=feed==="IEX"?"Alpaca IEX":feed==="delayed_sip"?"Alpaca consolidated delayed SIP":"Alpaca overnight indicative feed";
    const quotes=privateEnabled()?snapshots:Object.fromEntries(Object.entries(snapshots).map(([symbol,quote])=>{const {marketEvidence,...safe}=quote;void marketEvidence;return [symbol,safe];}));
    return NextResponse.json({status:"ok",source,feed,retrievedAt:new Date().toISOString(),quotes,notes:feed==="overnight"?["Overnight quotes are indicative. Overnight trade prints are 15-minute delayed on the free feed."]:feed==="delayed_sip"?["Consolidated SIP data may be delayed by up to 15 minutes."]:["IEX is a single-exchange feed."]},{headers:{"Cache-Control":"no-store, max-age=0"}});
  } catch (error) {
    return NextResponse.json({
      status: "unavailable", reason: error instanceof Error ? error.message : "Market data request failed.",
    }, { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } });
  }
}
