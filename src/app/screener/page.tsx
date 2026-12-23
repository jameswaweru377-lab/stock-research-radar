import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FullResearchShortlist } from "@/components/studio-dashboard";
import { marketSessionOpen } from "@/lib/studio/market-session";
import { columns, getPreset, parseMarketQuery, presets } from "@/lib/studio/market-screener";
import { calendarDay, researchIdeaHref, researchIdeas, secPeriod } from "@/lib/studio/research-ideas";
import { CompanyLogo } from "@/components/company-logo";
import { CurrencyAmount } from "@/components/currency";
import { ScreenSentence } from "@/components/screen-sentence";
import { isScreenerTrendKey } from "@/lib/studio/market-table-metrics";
import { shortCompanyName } from "@/lib/market/company-name";
import { readListingScreen } from "@/lib/market/listing-snapshot.server";
import { fullTableHref, orders, readOrder, readSentence, sentenceTrendColumn, type Order } from "@/lib/studio/screen-sentence";

export const metadata: Metadata = { title: "Stock screener" };
export const dynamic = "force-dynamic";

/** Screens run over every listed US company in the daily snapshot, joined to SEC annual
 * filings. The old 20-company bundled filter list is gone: it only ever showed demo rows. */
const screens: { key: keyof typeof presets; kind: string; detail: string }[] = [
  { key: "profitable-growth", kind: "tech", detail: "Revenue up 15% or more, with a profit and positive free cash flow." },
  { key: "value", kind: "shop", detail: "Profitable companies above $300M trading at 15 times earnings or less." },
  { key: "cash-machines", kind: "money", detail: "At least 20% of revenue turned into free cash flow." },
  { key: "quality", kind: "coin", detail: "Return on equity of 20% or more without heavy liabilities." },
  { key: "low-debt", kind: "media", detail: "Current assets twice current liabilities, and low total liabilities." },
  { key: "dividend", kind: "good", detail: "Dividend yield of 2% or more, paying out no more than 80% of profit." },
  { key: "quarter-growth", kind: "energy", detail: "Latest quarter's revenue up 15% or more on a year ago, with earnings growing." },
  { key: "large-cap", kind: "rest", detail: "Ranked by estimated market value." },
  { key: "gainers", kind: "health", detail: "Biggest rises in the last completed session." },
  { key: "unusual", kind: "make", detail: "Volume at least twice its recent average." },
  { key: "oversold", kind: "tech", detail: "RSI (14) at 30 or below." },
];
const href = (key: keyof typeof presets) => "/market-analysis?" + new URLSearchParams({ mode: "history", list: key, view: getPreset(key).preferred ?? "overview" });

const number = (value: number | null | undefined, digits = 0) => value == null || !Number.isFinite(value) ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: digits });
const growth = (value: number | null | undefined, digits = 0) => value == null || !Number.isFinite(value) ? "—" : <span className={value > 0 ? "d-up" : value < 0 ? "d-down" : undefined}>{(value > 0 ? "+" : value < 0 ? "−" : "") + Math.abs(value).toFixed(digits)}%</span>;

export default async function ScreenerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const query = typeof raw.q === "string" ? raw.q.trim().slice(0, 80) : "";
  // Header search and sector breadcrumbs: search the whole SEC directory, not a bundled list.
  if (query) redirect("/discover?q=" + encodeURIComponent(query));
  const sentence = readSentence(raw), order = readOrder(raw.order), full = fullTableHref(sentence, order);
  const snapshot = await readListingScreen(parseMarketQuery(Object.fromEntries(new URLSearchParams(full.split("?")[1]))));
  const trendColumn=sentenceTrendColumn(sentence);
  const coverage=snapshot?.trendCoverage;
  const trendWaiting=isScreenerTrendKey(trendColumn)&&coverage?.status!=="ready";
  const trendUnavailable=isScreenerTrendKey(trendColumn)&&coverage?.status==="ready"&&!coverage.available[trendColumn];
  const rows = snapshot?.table.rows.slice(0, 10) ?? [], total = trendWaiting||trendUnavailable?null:snapshot?.table.total ?? null;
  const session = calendarDay(snapshot?.session), companyDataChecked = calendarDay(snapshot?.fundamentalsFetchedAt, true);
  return <div className="d-stack">
    <section className="d-col" aria-labelledby="research-ideas"><h2 id="research-ideas" className="d-h2">Research ideas</h2>
      <nav className="d-tabs" aria-label="Research ideas">
        {researchIdeas.map(idea => <Link key={idea.key} prefetch={false} href={researchIdeaHref(idea.key)}>{idea.label}</Link>)}
      </nav>
    </section>
    <ScreenSentence sentence={sentence} order={order} total={total} fullHref={full} customHref={full + "&custom=1"}/>
    <section className="d-col" aria-labelledby="matches"><div className="d-between" style={{ alignItems: "center" }}><h2 id="matches" className="d-h2">{total === null ? "Results are being prepared" : total === 1 ? "1 company matches" : total.toLocaleString("en-US") + " companies match"}</h2>
      <nav className="d-tabs" aria-label="Order">{(Object.keys(orders) as Order[]).map(key => <Link key={key} prefetch={false} scroll={false} href={"/screener?" + new URLSearchParams({ ...sentence, order: key })} aria-current={key === order ? "page" : undefined}>{orders[key].label}</Link>)}</nav></div>
      {rows.length ? <div className="d-scroll" tabIndex={0} role="region" aria-label="Matching companies"><table className="d-table"><thead><tr><th scope="col">Company</th><th scope="col">Last close</th><th scope="col">Company value</th><th scope="col">Sales growth</th><th scope="col">Profit per $100 sold</th><th scope="col">Price for $1 of profit</th><th scope="col">{trendColumn==="change"?"1 day":columns[trendColumn].label}</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.symbol + row.exchange}><th scope="row"><Link className="d-name" prefetch={false} href={"/stocks/" + encodeURIComponent(row.symbol)}><CompanyLogo symbol={row.symbol} size={40}/><span><b>{shortCompanyName(row.name)}</b><small>{row.symbol}</small></span></Link></th>
          <td>{row.latestClose == null ? "—" : <CurrencyAmount value={row.latestClose}/>}</td><td>{row.fundamentals?.marketCap == null ? "—" : <CurrencyAmount value={row.fundamentals.marketCap} compact/>}</td><td>{growth(row.fundamentals?.revenueGrowth)}{row.fundamentals?.revenueGrowth != null && <><br/><small className="muted">{secPeriod(row.fundamentals.fiscalYear) ?? "Reporting period unavailable"}</small></>}</td><td>{row.fundamentals?.netMargin == null ? "—" : "$" + number(row.fundamentals.netMargin)}</td><td>{row.fundamentals?.pe == null ? "—" : <>{"$" + number(row.fundamentals.pe, 1)}<br/><small className="muted">{row.fundamentals.peBasis ?? secPeriod(row.fundamentals.fiscalYear) ?? "Earnings period unavailable"}</small></>}</td><td>{growth(columns[trendColumn].read(row), 2)}</td></tr>)}</tbody></table></div>
        : <p className="d-block d-note" role="status">{trendWaiting?"Price history for this period is being prepared. Try again shortly.":trendUnavailable?"No verified prices are available for this period yet.":snapshot ? "No company fits this sentence. Try changing one word." : "The daily list could not be read just now. Please try again in a few minutes."}</p>}
      {isScreenerTrendKey(trendColumn)&&coverage&&<p className="d-note">{coverage.status==="ready"?
        <>{(coverage.available[trendColumn]??0).toLocaleString("en-US")} of {coverage.total.toLocaleString("en-US")} priced listings have verified {columns[trendColumn].label.toLowerCase()} history{coverage.anchors?.[trendColumn]&&<> from <time dateTime={coverage.anchors[trendColumn]}>{coverage.anchors[trendColumn]}</time></>}. </>:
        <>{coverage.processed.toLocaleString("en-US")} of {coverage.total.toLocaleString("en-US")} priced listings checked. Results wait for the full scan. </>}</p>}
      <p className="d-note">{snapshot && <>Market close: {session ? <time dateTime={session}>{session}</time> : "date unavailable"}. SEC data checked: {companyDataChecked ? <time dateTime={companyDataChecked}>{companyDataChecked}</time> : "date unavailable"}. The check date is not a company filing date. Missing figures are unavailable, and rows without figures needed by an active filter do not match. </>}For research only.</p>
    </section>
    <section className="d-col" aria-labelledby="start-from"><h2 id="start-from" className="d-h2">Searches to start from</h2>
      <ul className="screen-starts">{screens.map(({ key, kind, detail }) => <li key={key}><Link prefetch={false} href={href(key)} data-kind={kind}><strong>{getPreset(key).label}</strong><span>{detail}</span></Link></li>)}</ul></section>
    <FullResearchShortlist sessionOpen={marketSessionOpen(new Date())}/>
  </div>;
}
