import { JobBadge } from "../../components/job-badge";
import { PageCover } from "../../components/page-cover";
import type { Metadata } from "next";
import { MarketDiscovery } from "@/components/market-discovery";
import { getDailyMarketDiscovery } from "@/lib/studio/market-discovery";
import { getIssuerScreenCoverage } from "@/lib/studio/market-wide-research.server";
import { ISSUER_SCREEN_BATCH } from "@/lib/studio/market-wide-research";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 240;
export const metadata: Metadata = { title: "Daily market discovery" };

export default async function MarketDiscoveryPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const [{ page }, result, screen] = await Promise.all([searchParams, getDailyMarketDiscovery(),getIssuerScreenCoverage().catch(()=>null)]);
  return <div className="d-stack d-tight">
    <PageCover kind="energy" shape="map" title="What the daily scan found" lede="Every eligible US listing, compared with the S&P 500 after each full session, to find new names worth studying."/>
    <section className="panel p-5 space-y-3" aria-labelledby="issuer-screen-coverage">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="issuer-screen-coverage" className="font-semibold text-lg">Market-wide financial research coverage</h2><JobBadge job="screen"/></div>
      {screen ? <>
        <dl className="studio-stat-grid">
          {([["SEC issuer universe",screen.issuers],["Financial screens attempted",screen.attempted],["Verified health and growth",screen.verified],["Incomplete evidence",screen.incomplete],["Unsupported issuer / rubric",screen.unsupported],["Provider unavailable",screen.unavailable],["Awaiting first screen",screen.pending]] as const).map(([label,value])=><div key={label}><dt className="muted text-xs">{label}</dt><dd className="font-semibold text-xl tabular-nums">{value.toLocaleString("en-US")}</dd></div>)}
        </dl>
        <p className="muted text-sm">Last completed attempt: {screen.lastAttemptAt ?? "None yet"}. Up to {ISSUER_SCREEN_BATCH} issuers per day, limited by provider availability and time. Share classes are screened once per SEC filer; price observations remain ticker-specific.</p>
      </> : <p role="status" className="muted">Financial screen storage or SEC catalog unavailable. Coverage cannot be confirmed.</p>}
      <p className="muted text-sm">Every catalog issuer enters a fair, persistent queue regardless of watchlist membership, price movement or price availability. Existing financial health and growth criteria nominate candidates for fresh price, valuation, risk and news verification. These are preliminary financial screens, not current investment scores. No AI requests are made by the batch.</p>
    </section>
    <MarketDiscovery result={result} page={Number(page ?? 1)}/>
  </div>;
}

