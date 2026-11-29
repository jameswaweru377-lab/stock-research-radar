import type { Metadata } from "next";
import { MarketDiscovery } from "@/components/market-discovery";
import { getDailyMarketDiscovery } from "@/lib/studio/market-discovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 240;
export const metadata: Metadata = { title: "Daily market discovery" };

export default async function MarketDiscoveryPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const [{ page }, result] = await Promise.all([searchParams, getDailyMarketDiscovery()]);
  return <div className="space-y-5">
    <header className="space-y-2">
      <p className="eyebrow">Discovery · Observed price changes</p>
      <h1 className="font-semibold tracking-tight">Market discovery</h1>
      <p className="muted">Scan every eligible US exchange listing in the SEC catalog daily, compare completed-session consolidated prices against SPY, and discover new research candidates.</p>
    </header>
    <MarketDiscovery result={result} page={Number(page ?? 1)}/>
  </div>;
}
