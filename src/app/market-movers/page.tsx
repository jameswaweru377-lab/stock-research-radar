import type { Metadata } from "next";
import { MarketDiscovery } from "@/components/market-discovery";
import { getDailyMarketDiscovery } from "@/lib/studio/market-discovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 240;
export const metadata: Metadata = { title: "Market Movers" };

export default async function MarketMoversPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const [{ page }, result] = await Promise.all([searchParams, getDailyMarketDiscovery()]);
  return <div className="space-y-5">
    <header className="space-y-2">
      <p className="eyebrow">Market intelligence · US listings</p>
      <h1 className="font-semibold tracking-tight">Market Movers</h1>
      <p className="muted text-sm">Ranked, source-verified market movements. No fabricated live signals.</p>
    </header>

    <section className="panel p-4 space-y-3" aria-labelledby="scanner-status">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="scanner-status" className="font-semibold">Scanner availability</h2>
        <span className="badge" data-status="delayed">Daily close data only</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><p className="muted text-xs">Intraday early detection</p><p className="font-semibold">Unavailable</p></div>
        <div><p className="muted text-xs">Premarket / after-hours</p><p className="font-semibold">Unavailable</p></div>
        <div><p className="muted text-xs">Automatic mover push alerts</p><p className="font-semibold">Not enabled</p></div>
      </div>
      <p className="muted text-xs">Current free quote access is IEX-only and limited to requested symbols. The daily market-wide history scan uses completed SIP bars where the configured account is entitled. A true all-market, minute-level scanner needs a verified permitted intraday feed and a scheduled alert-delivery setup. This page will not label delayed or missing data as live.</p>
    </section>

    <MarketDiscovery result={result} page={Number(page ?? 1)} />
  </div>;
}
