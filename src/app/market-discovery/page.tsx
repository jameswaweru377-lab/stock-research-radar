import type { Metadata } from "next";
import { MarketDiscovery } from "@/components/market-discovery";
import { getDailyMarketDiscovery } from "@/lib/studio/market-discovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;
export const metadata: Metadata = { title: "Daily market discovery" };

export default async function MarketDiscoveryPage() {
  const result = await getDailyMarketDiscovery();
  return <div className="space-y-5">
    <header className="space-y-2">
      <p className="eyebrow">Discovery · Observed price changes</p>
      <h1 className="text-4xl font-semibold tracking-tight">Daily market discovery</h1>
      <p className="muted">Automatically explore a small, rotating sample of SEC-listed associations beyond tracked company research. Compare completed daily prices against the same SPY observations without choosing a benchmark or symbols.</p>
    </header>
    <MarketDiscovery result={result}/>
  </div>;
}
