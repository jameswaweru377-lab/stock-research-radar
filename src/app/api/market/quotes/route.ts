import {marketApiFailure} from "../../../../lib/market/api-error";
import { privateEnabled } from "@/lib/private-session";
import { NextResponse } from "next/server";
import { getAlpacaSnapshots, parseMarketSymbols, readAlpacaSnapshots } from "@/lib/market/alpaca";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const symbols = parseMarketSymbols(url.searchParams.get("symbols"));
  if (!symbols) return NextResponse.json({ status: "error", reason: "Provide 1–30 valid comma-separated stock symbols." }, { status: 400 });
  const feedParam = url.searchParams.get("chartFeed");
  const chartFeed = privateEnabled() && symbols.length === 1 && (feedParam === "iex" || feedParam === "delayed_sip") ? feedParam : undefined;
  try {
    const reading = chartFeed ? { quotes: await getAlpacaSnapshots(symbols, chartFeed), liveFeedFailed: false } : await readAlpacaSnapshots(symbols);
    const snapshots = reading.quotes;
    // Enriched market observations are personal-use only; the private proxy authorizes the owner.
    const feeds=[...new Set(Object.values(snapshots).map(quote=>quote.marketEvidence?.feed??"unknown"))];
    const feed=feeds.length===1?feeds[0]:"mixed";
    const source=feed==="IEX"?"Alpaca IEX":feed==="delayed_sip"?"Alpaca consolidated delayed SIP":feed==="overnight"?"Alpaca overnight indicative feed":"Alpaca mixed market-data feeds";
    const notes=feed==="IEX"
      ?["IEX is a single-exchange feed, not consolidated US market coverage.","The latest eligible IEX trade may remain unchanged when no new IEX trade occurs."]
      :feed==="delayed_sip"
        ?["Consolidated SIP prices are delayed by up to 15 minutes.","The latest provider timestamp is shown so delayed or stale prices are not mistaken for live trades."]
        :feed==="overnight"
          ?["Overnight quotes are indicative bid/ask midpoints. They are not executable trade prices.","Overnight trade prints are delayed by 15 minutes on the free feed."]
          :["Each stock identifies its actual source feed and provider timestamp.","Prices may be stale when the relevant market session is closed."];
    const quotes = privateEnabled() ? snapshots : Object.fromEntries(Object.entries(snapshots).map(([symbol,quote])=>{
      const {marketEvidence,...existingQuote}=quote; void marketEvidence;
      return [symbol,existingQuote];
    }));
    return NextResponse.json({
      status: "ok", source, feed,
      retrievedAt: Object.values(snapshots).map(quote=>quote.marketEvidence?.retrievedAt).filter((stamp):stamp is string=>typeof stamp==="string").sort()[0]??new Date().toISOString(), quotes,
      notes: reading.liveFeedFailed ? [...notes, "The live IEX request failed, so these prices come from the 15-minute delayed feed. Try again in a minute."] : notes,
      ...(reading.liveFeedFailed ? { liveFeedFailed: true } : {}),
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    return NextResponse.json({
      status: "unavailable", ...marketApiFailure("QUOTES_UNAVAILABLE",error),
    }, { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } });
  }
}
