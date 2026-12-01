import type { Metadata } from "next";
import { MarketMovers } from "@/components/market-movers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata: Metadata = { title: "Market Movers" };

export default function MarketMoversPage() {
  return <div className="space-y-3">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="eyebrow">US equities</p><h1 className="font-semibold tracking-tight">Market Movers</h1><p className="muted text-sm">Top daily gainers and losers from a full scan of eligible active US common stocks using IEX data.</p></div>
      <span className="muted text-xs">Live market session · refreshes every 10 seconds</span>
    </header>
    <MarketMovers/>
  </div>;
}
