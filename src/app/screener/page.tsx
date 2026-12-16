import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FullResearchShortlist } from "@/components/studio-dashboard";
import { marketSessionOpen } from "@/lib/studio/market-session";
import { getPreset, getView, presets } from "@/lib/studio/market-screener";

export const metadata: Metadata = { title: "Stock screener" };
export const dynamic = "force-dynamic";

/** Screens run over every listed US company in the daily snapshot, joined to SEC annual
 * filings. The old 20-company bundled filter list is gone: it only ever showed demo rows. */
const screens: { key: keyof typeof presets; detail: string }[] = [
  { key: "profitable-growth", detail: "Revenue up 15% or more, with a profit and positive free cash flow." },
  { key: "value", detail: "Profitable companies above $300M trading at 15 times earnings or less." },
  { key: "cash-machines", detail: "At least 20% of revenue turned into free cash flow." },
  { key: "quality", detail: "Return on equity of 20% or more without heavy liabilities." },
  { key: "low-debt", detail: "Current assets twice current liabilities, and low total liabilities." },
  { key: "dividend", detail: "Dividend yield of 2% or more, paying out no more than 80% of profit." },
  { key: "quarter-growth", detail: "Latest quarter's revenue up 15% or more on a year ago, with earnings growing." },
  { key: "large-cap", detail: "Ranked by estimated market value." },
  { key: "gainers", detail: "Biggest rises in the last completed session." },
  { key: "unusual", detail: "Volume at least twice its recent average." },
  { key: "oversold", detail: "RSI (14) at 30 or below." },
];
const href = (key: keyof typeof presets) => "/market-analysis?" + new URLSearchParams({ mode: "history", list: key, view: getPreset(key).preferred ?? "overview" });

export default async function ScreenerPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 80) : "";
  // Header search and sector breadcrumbs: search the whole SEC directory, not a bundled list.
  if (query) redirect("/discover?q=" + encodeURIComponent(query));
  return <div className="space-y-4">
    <section className="panel terminal-content-card space-y-3" aria-labelledby="screener-title">
      <h1 id="screener-title" className="font-semibold">Stock screener</h1>
      <p className="muted text-sm">Every listed US company, using the last completed session from Alpaca SIP and each company&apos;s latest annual SEC filing. Blank cells mean the evidence is missing.</p>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {screens.map(({ key, detail }) => <li key={key}><Link className="control screen-preset h-full" prefetch={false} href={href(key)}>
          <strong>{getPreset(key).label}</strong><span className="muted block text-sm">{detail} · {getView(getPreset(key).preferred ?? "overview").label} view</span>
        </Link></li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Link className="action" prefetch={false} href="/market-analysis?mode=history&list=all&view=fundamentals">Screen all companies</Link>
        <Link className="control" prefetch={false} href="/market-analysis?mode=history&list=all&view=valuation&custom=1">Build your own screen</Link>
        <Link className="control" href="/discover">Search the SEC directory</Link>
      </div>
    </section>
    <FullResearchShortlist sessionOpen={marketSessionOpen(new Date())}/>
  </div>;
}
