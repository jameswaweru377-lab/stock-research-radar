import type { Metadata } from "next";
import { MarketMovers } from "@/components/market-movers";
import { getDailyMarketDiscovery } from "@/lib/studio/market-discovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 240;
export const metadata: Metadata = { title: "Market Movers" };

export default async function MarketMoversPage() {
  const result = await getDailyMarketDiscovery();
  return <div className="space-y-4">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="eyebrow">US equities</p><h1 className="font-semibold tracking-tight">Market Movers</h1><p className="muted text-sm">The 20 biggest daily price moves across the supported US listing universe.</p></div>
      <span className="muted text-xs">Updated from latest completed session · {result.asOf ?? "No verified session"}</span>
    </header>
    <MarketMovers result={result}/>
  </div>;
}
