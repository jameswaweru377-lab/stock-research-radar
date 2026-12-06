import type { Metadata } from "next";
import Link from "next/link";
import { TerminalMarketTabs } from "@/components/terminal-market-tabs";
import { CompanyLogo } from "@/components/company-logo";
import { marketSessionOpen } from "@/lib/studio/market-session";
import { MarketListings } from "@/components/market-listings";
import { getExchangeDirectory } from "@/lib/market/exchange-directory.server";
import { getActiveUsListings } from "@/lib/market/alpaca-movers";
import { pageMarketListings } from "@/lib/market/listing-browser";
import { collectBoundedEvidence } from "@/lib/studio/fundamental-batch";
import { sharedSecLimiterConfigured } from "@/lib/sec/shared-limiter";
import { getSecResearchByAssociation } from "@/lib/sec/service";
import { discoveredSector } from "@/lib/studio/research-candidates";
import { researchProfiles } from "@/lib/data/seed";
import { CurrencyAmount } from "@/components/currency";
import { getSecDiscoveryCatalog } from "@/lib/sec/discovery-catalog";
import { getDailyMarketDiscovery, type MarketDiscoveryRow } from "@/lib/studio/market-discovery";
import { getIssuerScreen } from "@/lib/studio/market-wide-research.server";
import {
  columns, getPreset, getView, parseMarketQuery, presets, screenMarket, views,
  type ColumnKey, type MarketQuery,
} from "@/lib/studio/market-screener";
import styles from "./markets.module.css";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 240;
export const metadata: Metadata = { title: "US Market Screener" };
const base = "/market-analysis";
const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, notation: "compact" });
const decimals = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function link(query: MarketQuery, updates: Partial<MarketQuery>) {
  const next = { ...query, page: 1, ...updates };
  const params = new URLSearchParams({ mode: "history", list: next.preset, view: next.view });
  if (next.q) params.set("q", next.q);
  if (next.exchange) params.set("exchange", next.exchange);
  if (next.sort) { params.set("sort", next.sort); params.set("dir", next.direction); }
  if (next.page > 1) params.set("page", String(next.page));
  return base + "?" + params.toString();
}

function valueDisplay(key: ColumnKey, value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return <span className="muted" aria-label="Unavailable">—</span>;
  const kind = columns[key].format;
  if (kind === "money" || kind === "compact-money") return <CurrencyAmount value={value} />;
  if (kind === "percent") {
    const moving = key === "change" || key === "week" || key === "month" || key === "revenue" || key === "earnings";
    return <span data-move={moving && value !== 0 ? (value > 0 ? "up" : "down") : undefined}>
      {moving && value > 0 ? "+" : ""}{decimals.format(value)}%
    </span>;
  }
  return (key === "volume" ? numbers : decimals).format(value) + (kind === "multiple" ? "×" : "");
}

export default async function MarketAnalysisPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw=await searchParams;
  const isOpen = marketSessionOpen(new Date());
  const extended = raw.mode === "extended";
  const hasScreen = raw.mode === "history" || raw.list || raw.view || raw.sort || raw.exchange;
  if (extended || !hasScreen) {
    const q=typeof raw.q==="string"?raw.q.trim().slice(0,80):"";
    const [exchange,daily,issuers] = await Promise.all([getExchangeDirectory().catch(() => null),getDailyMarketDiscovery().catch(() => null),getIssuerScreen()]);
    const alpaca = exchange ? null : await getActiveUsListings().catch(() => null);
    const catalog = exchange || alpaca ? null : await getSecDiscoveryCatalog();
    const records = exchange ?? alpaca ?? (catalog?.status === "ok" ? catalog.catalog.records : []);
    const source = exchange ? "Nasdaq Trader" : alpaca ? "Alpaca active US exchange listings" :
      catalog?.status === "ok" ? "SEC exchange directory" : undefined;
    const observations=new Map(daily?.rows.map(row=>[row.symbol+"|"+row.exchange.toUpperCase(),row]));
    const sicByCik=new Map(issuers.records.map(issuer=>[issuer.cik,issuer.sic]));
    const sectors=new Map(researchProfiles.map(profile=>[profile.symbol,profile.sector]));
    const listings=pageMarketListings(records.map(record=>{
      const row=observations.get(record.symbol+"|"+record.exchange.toUpperCase());
      const metrics=row?.metrics;
      return {...record,sector:sectors.get(record.symbol)??(row?discoveredSector(sicByCik.get(row.cik)??"")??undefined:undefined),
        session:daily?.asOf&&row?.status==="ok"&&metrics&&row.latestClose!==null&&row.returnPercent!==null
          ? {date:daily.asOf,close:row.latestClose,change:row.returnPercent,volume:metrics.volume,relativeVolume:metrics.relativeVolume,sparkline:metrics.sparkline}
          : undefined};
    }),q,Number(raw.page??1));
    const eligible=listings.rows.filter(row=>row.session&&observations.get(row.symbol+"|"+row.exchange.toUpperCase()));
    const issuerEvidence=sharedSecLimiterConfigured()?await collectBoundedEvidence([...new Set(eligible.map(row=>row.symbol+"|"+row.exchange.toUpperCase()))],3,2200,
      key=>getSecResearchByAssociation(observations.get(key)!)):null;
    const rows=listings.rows.map(row=>{
      const evidence=issuerEvidence?.get(row.symbol+"|"+row.exchange.toUpperCase());
      if(evidence?.status!=="ok"||!row.session)return row;
      const latest=evidence.ownership?.latest;
      const age=latest?(Date.parse(row.session.date)-Date.parse(latest.asOf))/86400000:Infinity;
      const marketCap=latest&&evidence.identity?.entityType==="operating"&&evidence.identity.listings.length===1&&age>=0&&age<=120&&latest.filed<=row.session.date
        ? row.session.close*latest.shares:undefined;
      return {...row,sector:row.sector??discoveredSector(evidence.identity?.sic??"")??undefined,marketCap,marketCapAsOf:latest?.asOf};
    });
    return <div className="terminal-markets space-y-3">
      <h1 className="sr-only">Markets</h1>
      <TerminalMarketTabs market="stocks" actions={<>
        <Link href="/market-analysis?mode=history" prefetch={false}>Last completed session</Link>
        {extended
          ? <Link href="/market-analysis" prefetch={false}>Regular listings</Link>
          : <Link href="/market-analysis?mode=extended" prefetch={false}>Extended hours</Link>}
      </>}/>
      <MarketListings {...listings} rows={rows} sessionOpen={isOpen} extended={extended} query={q} catalogCount={records.length}
        source={source} reason={source ? undefined : "The US listing directory is temporarily unavailable."}/>
    </div>;
  }
  const query = parseMarketQuery(raw);
  const view = getView(query.view);
  const preset = getPreset(query.preset);
  const [market, catalog, finance] = await Promise.all([
    getDailyMarketDiscovery(), getSecDiscoveryCatalog().catch(() => null),
    view.financial ? getIssuerScreen() : Promise.resolve(null),
  ]);
  const listingKey = (row: { symbol: string; exchange: string; cik: string }) => [row.symbol, row.exchange, row.cik].join("|");
  const rows = new Map(market.rows.map(row => [listingKey(row), row]));
  // Keep listings searchable even when their provider symbol or price is unavailable.
  if (catalog?.status === "ok") {
    for (const listing of catalog.catalog.records) {
      const key = listingKey(listing);
      if (rows.has(key)) continue;
      const unavailable: MarketDiscoveryRow = { ...listing, status: "unavailable", latestClose: null, retrievedAt: null,
        returnPercent: null, relativePercentPoints: null, reason: "No comparable daily price in the current scan." };
      rows.set(key, unavailable);
    }
  }
  const statements = new Map(finance?.records.filter(row => row.status === "verified" || row.status === "incomplete")
    .map(row => [row.cik, row]));
  const table = screenMarket([...rows.values()].map(row => ({ ...row, financial: statements.get(row.cik) })), query);
  const exchanges = [...new Set([...rows.values()].map(row => row.exchange))].sort();
  const sortable = (key: ColumnKey | "symbol", label: string) => {
    const current = table.sort === key;
    const nextAscending = current ? !table.asc : key === "symbol";
    return <th key={key} scope="col" aria-sort={current ? (table.asc ? "ascending" : "descending") : undefined}>
      <Link prefetch={false} href={link(query, { sort: key, direction: nextAscending ? "asc" : "desc" })}>
        {label}{current && <span aria-hidden="true"> {table.asc ? "↑" : "↓"}</span>}
      </Link>
    </th>;
  };

  return <div className={styles.screener + " terminal-markets"}>
    <h1 className="sr-only">Markets</h1>
    <TerminalMarketTabs market="stocks" actions={<>
      <Link href="/market-analysis" prefetch={false}>Regular listings</Link>
      <Link href="/market-analysis?mode=extended" prefetch={false}>Extended hours</Link>
    </>}/>
    <section className="terminal-market-reference" aria-label="Market benchmark">
      <div><p>S&amp;P 500 tracker · {market.benchmark}</p><strong>{valueDisplay("change", market.benchmarkReturn)}</strong></div>
      <span>{market.asOf && <><time dateTime={market.asOf}>{market.asOf}</time> · </>}{rows.size.toLocaleString("en-US")} listings · {market.coverage.aligned.toLocaleString("en-US")} with comparable prices</span>
    </section>

    <nav className="terminal-tab-strip" aria-label="Screener table views">
      {Object.entries(views).map(([key, item]) => <Link key={key} prefetch={false} aria-current={key === query.view ? "page" : undefined}
        href={link(query, { view: key as MarketQuery["view"], sort: undefined })}>{item.label}</Link>)}
    </nav>
    <section className={styles.board} aria-label="US stock results">
      <form className={styles.filters} action={base} aria-label="Filter US stocks">
        <input type="hidden" name="mode" value="history" />
        <input type="hidden" name="fromView" value={query.view} />
        <input type="hidden" name="fromList" value={query.preset} />
        <label>Stock list<select name="list" defaultValue={query.preset} key={query.preset}>
          {Object.entries(presets).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
        </select></label>
        <label>Exchange<select name="exchange" defaultValue={query.exchange} key={query.exchange}>
          <option value="">All exchanges</option>{exchanges.map(exchange => <option key={exchange}>{exchange}</option>)}
        </select></label>
        <label className={styles.search}>Find a stock<input type="search" name="q" placeholder="Ticker or company" defaultValue={query.q} key={query.q} maxLength={80} /></label>
        <button type="submit" className="action">Apply</button>
      </form>

      {preset.unavailable ? <p className={styles.message} role="status">{preset.unavailable}</p> :
        <>
          {market.status !== "ok" && market.reason && <p className={styles.message} role="status">{market.reason}</p>}
          {view.note && <p className={styles.message}>{view.note}</p>}
          {view.financial && <p className={styles.message}>{finance?.status === "ok"
            ? "SEC financial evidence is available as issuers complete screening. Dates refer to the latest evidence period."
            : "Stored SEC financial evidence is unavailable."}</p>}
          {table.rows.length > 0 ? <div className={styles.scroll}>
            <table className={styles.table}>
              <caption className="sr-only">{preset.label} · {view.label}</caption>
              <thead><tr>{sortable("symbol", "Symbol")}<th scope="col">Name</th>
                {view.columns.map(key => sortable(key, columns[key].label))}
                {view.financial && <th scope="col">Evidence period</th>}
              </tr></thead>
              <tbody>{table.rows.map(row => <tr key={listingKey(row)}>
                <th scope="row"><Link className="terminal-market-symbol" href={"/chart/" + encodeURIComponent(row.symbol)} prefetch={false}><CompanyLogo symbol={row.symbol} size={22}/>{row.symbol}</Link></th>
                <td className={styles.name} title={row.exchange}>{row.name}</td>
                {view.columns.map(key => <td key={key}>{valueDisplay(key, columns[key].read(row))}</td>)}
                {view.financial && <td>{row.financial?.asOf ?? "—"}</td>}
              </tr>)}</tbody>
            </table>
          </div> : <p className={styles.message} role="status">{rows.size === 0 ? "Listing data is unavailable." : "No covered listings match these filters."}</p>}
        </>}

      <footer className={styles.footer}>
        <span>{table.total.toLocaleString("en-US")} matches{table.pages > 1 && <> · Page {table.page} of {table.pages}</>}</span>
        <nav className={styles.pagination} aria-label="Stock pages">
          {table.page > 1 && <Link className="control" prefetch={false} href={link(query, { page: table.page - 1 })}>Previous</Link>}
          {table.page < table.pages && <Link className="control" prefetch={false} href={link(query, { page: table.page + 1 })}>Next</Link>}
        </nav>
      </footer>
    </section>
    <p className="muted text-sm">SEC Exchange Catalog and Alpaca SIP daily data. Prices use split-adjusted completed sessions. A dash indicates missing evidence. Estimated traded value uses closing price × volume.</p>
  </div>;
}

