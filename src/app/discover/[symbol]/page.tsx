import type { Metadata } from "next";
import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
import { notFound } from "next/navigation";
import { DiscoveryHistoryForm } from "@/components/discovery";
import { getSecDiscoveryCatalog, parseDiscoverySymbol, secFilingUrl } from "@/lib/sec/discovery-catalog";
import { getActiveCandidate } from "@/lib/studio/daily-research.server";
import { companyEventLabels, getCompanyEventArchive } from "@/lib/sec/company-event-archive";
import { getIssuerScreen } from "@/lib/studio/market-wide-research.server";
import { normalizeSymbol } from "@/lib/data/symbol";
import { researchSymbols } from "@/lib/data/seed";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 240;

export const metadata: Metadata = { title: "SEC discovery profile" };
const curated = new Set<string>(researchSymbols);
function historicalRange(now = new Date()) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const endMs = Date.parse(today + "T00:00:00Z") - 86_400_000;
  return { start: new Date(endMs - 365 * 86_400_000).toISOString().slice(0, 10), end: new Date(endMs).toISOString().slice(0, 10) };
}

export default async function DiscoveryDetailPage({ params }: { params: Promise<{ symbol: string }> }) {
  const symbol = parseDiscoverySymbol((await params).symbol);
  if (!symbol) notFound();
  const result = await getSecDiscoveryCatalog();
  const row = result.status === "ok" ? result.catalog.records.find(association => association.symbol === symbol) : undefined;
  if (!row || result.status !== "ok") return <article className="space-y-4">
    <Link className="underline font-semibold" href="/discover">Back to discovery</Link>
    <section className="panel p-6 space-y-3">
      <h1 className="text-3xl font-semibold">{symbol} · SEC association unavailable</h1>
      <p className="muted" role="status">{result.status === "unavailable" ? result.reason : "No eligible unambiguous SEC ticker and US-exchange association could be found. This does not prove a security is unlisted."}</p>
      {curated.has(symbol) && <Link href={`/stocks/${symbol}`} className="control">Open curated research profile</Link>}
    </section>
  </article>;
  const [candidate,screen,events] = await Promise.all([curated.has(symbol)?Promise.resolve(null):getActiveCandidate(symbol),getIssuerScreen(),getCompanyEventArchive(row.cik)]);
  const active=!!candidate;
  const financial=screen.records.find(record=>record.cik===row.cik);
  const link = secFilingUrl(row.cik);
  const configured = process.env.ALPACA_HISTORY_ENABLED === "true" && Boolean(process.env.ALPACA_API_KEY && process.env.ALPACA_API_SECRET);
  const { start, end } = historicalRange();
  return <article className="space-y-5">
    <Link href="/discover" className="underline text-sm font-semibold">Back to discovery</Link>
    <header className="panel p-6 space-y-3">
      <p className="eyebrow">{row.symbol} · {row.exchange} · SEC discovery association</p>
      <h1 className="font-semibold tracking-tight"><CompanyLogo symbol={row.symbol} size={42}/> {row.name}</h1>
      <p className="muted">SEC filer CIK: {row.cik} · Catalog retrieved {new Date(result.catalog.retrievedAt).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })} UTC</p>
      <p className="muted">{curated.has(symbol) ? "This symbol is also in the curated research universe." : active ? "Selected for today’s research cohort; ranking depends on verified evidence." : "Discovery only. This issuer is not in today’s automatic scoring cohort."}</p>
      <div className="flex flex-wrap gap-2">{(curated.has(symbol)||active) && <Link className="action" href={`/stocks/${row.symbol}`}>Open full company research</Link>}{normalizeSymbol(symbol)&&<Link className="control" href={"/portfolio?symbol="+encodeURIComponent(symbol)}>Paper trade</Link>}</div>
    </header>
    <section className="panel p-5 space-y-3">
      <h2 className="text-xl font-semibold">Market-wide financial screening</h2>
      {screen.status!=="ok"?<p className="muted">Screening coverage cannot be confirmed.</p>:!financial?<p className="muted">Awaiting first automatic financial screen. This issuer is in the market-wide queue.</p>:<>
        <p className="muted">Latest screen: {financial.status==="verified"?"Financial health and annual growth verified":financial.status==="incomplete"?"Incomplete issuer financial evidence":financial.status==="unsupported"?"Issuer or industry needs a specialised rubric":"SEC evidence unavailable"} · {financial.attemptedAt} UTC.</p>
        {financial.asOf && <p className="muted text-sm">Reported period ended {financial.asOf}. SEC EDGAR; issuer screen under ticker {financial.symbol}.</p>}
        <dl className="studio-stat-grid">
          {([["Annual revenue growth",financial.revenueGrowth],["Annual earnings growth",financial.profitGrowth],["Debt / assets",financial.debtToAssets]] as const).map(([label,value])=><div key={label}><dt className="muted text-xs">{label}</dt><dd className="font-semibold">{value===null?"Unavailable":value.toFixed(1)+"%"}</dd></div>)}
        </dl>
      </>}
      <p className="muted text-sm">This stored issuer screen is preliminary and may be stale. Only fresh price, financial, risk, valuation and news checks can produce a current research score.</p>
      <Link className="underline" href="/market-discovery">View market-wide coverage and queue progress</Link>
    </section>
    <section className="panel p-5 space-y-3">
      <h2 className="text-xl font-semibold">Historical company events</h2>
      {events.status === "unavailable" ? <p className="muted">The company event archive is unavailable.</p>
        : events.filings.length === 0 ? <p className="muted">No historical filings for this issuer have been added to the event archive.</p>
        : <details open>
          <summary className="font-semibold">Latest {events.filings.length} archived SEC filings</summary>
          <ul className="space-y-2 mt-2">{events.filings.map(event => {
            const href = "https://www.sec.gov/Archives/edgar/data/" + Number(row.cik) + "/" +
              event.accession.replaceAll("-", "") + "/" + event.accession + "-index.html";
            return <li key={event.accession}>
              <a className="underline font-semibold" href={href} target="_blank" rel="noreferrer">{event.form}</a>
              {" · "}<time dateTime={event.accepted_at}>{new Date(event.accepted_at).toISOString().slice(0, 10)} UTC</time>
              <div className="muted text-sm">{event.items.map(item => companyEventLabels[item]).join(" · ")}</div>
            </li>;
          })}</ul>
        </details>}
      <p className="muted text-sm">Categories come from items the company reported in SEC filings. Coverage varies by issuer and date.</p>
    </section>
    <div className="studio-grid" data-layout="equal">
    <section className="panel studio-card">
      <h2 className="text-xl font-semibold">Official SEC filing record</h2>
      <p className="muted text-sm">Read the filing issuer’s recent reports and use the securities registration information to confirm the instrument. The association is not evidence of common-share ownership, live listing, broker availability or financial quality. SEC does not guarantee catalog scope or accuracy.</p>
      {link && <a className="action" href={link} target="_blank" rel="noreferrer">Open SEC filings for CIK {row.cik}</a>}
      <p className="muted text-xs">Source: <a className="underline" href={result.catalog.sourceUrl} target="_blank" rel="noreferrer">{result.catalog.source}</a> · {result.catalog.coverage.eligibleCount.toLocaleString("en-US")} eligible associations in this retrieved catalog.</p>
    </section>
    <section className="panel p-5 space-y-3">
      <h2 className="text-xl font-semibold">Research historical prices</h2>
      <p className="muted text-sm">Download authorized completed daily OHLCV data for this single symbol only. Dates must be from 2016 onward, with no more than 1096 calendar days including the first and last. Data is Alpaca IEX, in USD, split-adjusted and excludes dividends; the single-exchange history may be incomplete or unavailable.</p>
      <DiscoveryHistoryForm symbol={row.symbol} start={start} end={end} enabled={configured}/>
      <p className="muted text-sm">This is a manual research export, not continuous monitoring or a brokerage connection.</p>
    </section></div>
  </article>;
}


