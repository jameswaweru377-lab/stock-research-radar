import {MarketsReferenceHeading} from "@/components/markets-reference-heading";
import {MarketsTop} from "@/components/markets-reference-benchmarks";
import {readMarketMap} from "@/lib/market/market-map.server";
import type { Metadata } from "next";
import { parseListingSort,parseListingFilters,clampRows,viewWindow,marketsDirectorySort,defaultListingSort,MARKET_PAGE_SIZE } from "../../lib/market/listing-browser";
import Link from "next/link";
import { cookies } from "next/headers";
import { FitRows } from "@/components/fit-rows";
import { CompanyLogo } from "@/components/company-logo";
import { MarketSymbolRow } from "@/components/market-symbol-row";
import { MarketListingsView } from "@/components/market-listings";
import { readListingPage,readListingScreen } from "@/lib/market/listing-snapshot.server";
import { readExtendedPage } from "@/lib/market/extended-listings.server";
import { isPhase, type Phase } from "@/lib/market/extended-listings";
import { ExtendedListings } from "./session-tabs";
import { lastCompletedSipSession } from "@/lib/studio/market-session";
import {isScreenerTrendKey} from "@/lib/studio/market-table-metrics";
import { CurrencyAmount } from "@/components/currency";
import {
  columns, describeFilter, encodeFilters, filterableColumns, filterUnit, getPreset, getView, MAX_FILTERS, parseMarketQuery, presets, views,
  type ColumnKey, type MarketQuery, type ScreenRow,
} from "@/lib/studio/market-screener";
import { calendarDay, researchIdea } from "@/lib/studio/research-ideas";
import { PHASE_LABEL } from "@/lib/sec/lifecycle-phase";
import styles from "./markets.module.css";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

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
  if (next.filters.length) params.set("f", encodeFilters(next.filters));
  if (next.page > 1) params.set("page", String(next.page));
  return base + "?" + params.toString();
}

/** Lifecycle phase cell: the label, or Unclear / Not labelled with the reason on hover. */
function phaseDisplay(row: ScreenRow) {
  const l = row.fundamentals?.lifecycle;
  if (!l) return <span className="muted" aria-label="Unavailable">—</span>;
  const text = l.phase ? PHASE_LABEL[l.phase] + (l.confidence === "low" ? " (early read)" : "") : l.status === "not-labelled" ? "Not labelled" : "Unclear";
  return <span className={l.phase ? undefined : "muted"} title={l.reason}>{text}</span>;
}

function valueDisplay(key: ColumnKey, value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return <span className="muted" aria-label="Unavailable">—</span>;
  const kind = columns[key].format;
  if (kind === "money" || kind === "compact-money") return <CurrencyAmount value={value} compact={kind === "compact-money"} />;
  if (kind === "percent") {
    const moving = key === "change" || key === "week" || key === "month" || key === "revenue" || key === "earnings" || key === "salesGrowth" || key === "growth3y" || key === "qRevenueGrowth" || key === "qEarningsGrowth";
    return <span data-move={moving && value !== 0 ? (value > 0 ? "up" : "down") : undefined}>
      {moving && value > 0 ? "+" : ""}{decimals.format(value)}%
    </span>;
  }
  return (key === "volume" ? numbers : decimals).format(value) + (kind === "multiple" ? "×" : "");
}

export default async function MarketAnalysisPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw=await searchParams;
  // The big map belongs to the plain page; once you filter, sort or page, the list comes straight after the title.
  const plain=!Object.keys(raw).length;
  const expected=lastCompletedSipSession(new Date());
  const now=new Date();
  // Keep the company directory fixed. Extended-session lists remain available on demand.
  const mode:Phase|"regular"=isPhase(raw.mode)?raw.mode:raw.mode==="extended"?"after-hours":"regular";
  const top=plain?<MarketsTop map={await readMarketMap()} initialTime={now.valueOf()}/>:<MarketsReferenceHeading initialTime={now.valueOf()}/>;
  if(isPhase(mode)){
    // The service sends 30 rows a page; people see as many as fit their screen (10 to 30), cut out of one or two service pages.
    const size=clampRows((await cookies()).get("mk-rows")?.value),want=Math.max(1,Math.floor(Number(raw.page??1))||1);
    const win=viewWindow(want,size);
    const [stored,more]=await Promise.all([readExtendedPage(mode,{...raw,page:String(win.first)}),win.spills?readExtendedPage(mode,{...raw,page:String(win.first+1)}):null]);
    const viewPages=stored?Math.max(1,Math.ceil(stored.matches/size)):1,page=Math.min(want,viewPages),w=viewWindow(page,size);
    const data=stored&&{...stored,rows:[...stored.rows,...(more?.rows??[])].slice(w.offset,w.offset+size),page,pages:viewPages};
    return <div className="d-stack terminal-markets">{top}<div className="d-col"><ExtendedListings phase={mode} data={data} raw={raw} pageSize={size}/><FitRows rows={size}/></div></div>;
  }
  const hasScreen = raw.mode === "history" || raw.list || raw.view || raw.sort || raw.exchange;
  if (!hasScreen) {
    const q=typeof raw.q==="string"?raw.q.trim().slice(0,80):"";
    const listSort=raw.by===undefined?marketsDirectorySort:parseListingSort(raw.by,raw.dir);
    const filters=parseListingFilters(raw);
    // A directory page is one complete stored page, independent of viewport or cookies.
    const want=Math.max(1,Math.floor(Number(raw.page??1))||1);
    const snapshot=await readListingPage(q,want,undefined,{by:listSort.key,dir:listSort.asc?"asc":"desc"},filters);
    const listings={rows:snapshot?.rows??[],page:snapshot?.page??1,pages:snapshot?.pages??1,total:snapshot?.matches??0};
    // Older listings workers temporarily return their volume order while the new Worker rolls out.
    const displayedSort=snapshot?.sort??(snapshot?defaultListingSort:listSort);
    const reason=!snapshot?"Listings are being prepared. Please check again shortly.":
      snapshot.session!==expected?"Latest completed-session snapshot is pending; showing the previous successful session.":undefined;
    return <div className="d-stack terminal-markets">{top}
      <div className={"d-col "+styles.directory}><MarketListingsView {...listings} pageSize={MARKET_PAGE_SIZE} sort={displayedSort} filters={filters} sectors={snapshot?.sectors??[...new Set([...Object.keys(snapshot?.marketContext?.sectors??{}),...(snapshot?.rows.flatMap(row=>row.sector&&row.sector!=="ETF"?[row.sector]:[])??[])])].sort()} sessionOpen={false} snapshotOnly query={q} catalogCount={snapshot?.total} quotes={{}}
        source={snapshot?.source} reason={reason} asOf={snapshot?.generatedAt} sessionDate={snapshot?.session}/></div>
    </div>;
  }
  const query = parseMarketQuery(raw);
  const view = getView(query.view);
  const preset = getPreset(query.preset);
  const snapshot=await readListingScreen(query);
  const trendFilters=query.filters.map(filter=>filter.key).filter(isScreenerTrendKey);
  const trendCoverage=snapshot?.trendCoverage;
  const trendWaiting=trendFilters.length>0&&trendCoverage?.status!=="ready";
  const trendUnavailable=trendFilters.length>0&&trendCoverage?.status==="ready"&&trendFilters.some(key=>!trendCoverage.available[key]);
  const idea = researchIdea(query.preset), session = calendarDay(snapshot?.session);
  const companyDataChecked = calendarDay(snapshot?.fundamentalsFetchedAt, true);
  const listingKey = (row: { symbol: string; exchange: string; cik: string }) => [row.symbol, row.exchange, row.cik].join("|");
  const table=snapshot?.table??{rows:[],total:0,pages:1,page:1,sort:query.sort??"symbol",asc:true};
  const exchanges=snapshot?.exchanges??[];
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
    <MarketsReferenceHeading initialTime={now.valueOf()} title={preset.label}/>
    <p className="d-note">{snapshot && <>Market close: {session ? <time dateTime={session}>{session}</time> : "date unavailable"}. </>}{(snapshot?.total??0).toLocaleString("en-US")} listings, {(snapshot?.covered??0).toLocaleString("en-US")} with completed prices.</p>

    <nav className="terminal-compact-tabs terminal-view-tabs" aria-label="Screener table views">
      {Object.entries(views).map(([key, item]) => <Link key={key} prefetch={false} aria-current={key === query.view ? "page" : undefined}
        href={link(query, { view: key as MarketQuery["view"], sort: undefined })}>{item.label}</Link>)}
    </nav>
    <section className={styles.board} aria-label="US stock results">
      {idea && <p className={styles.message}><strong>Why companies match:</strong> {idea.rule} Missing required figures don’t qualify.</p>}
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
        <label className={styles.search}>Find a stock<input type="search" name="q" placeholder="Ticker or name" defaultValue={query.q} key={query.q} maxLength={80} /></label>
        <details className={styles.custom} open={query.filters.length > 0 || raw.custom === "1"}>
          <summary>Your filters{query.filters.length > 0 && <> ({query.filters.length})</>}</summary>
          <p className="muted text-xs">Set a lower or upper limit on any column. Percent columns use percentage points; money columns marked “USD millions” use millions. A stock with no figure for a filtered column is left out.</p>
          {Array.from({ length: Math.min(MAX_FILTERS, query.filters.length + 2) }, (_, index) => {
            const current = query.filters[index], n = index + 1;
            return <fieldset key={n + ":" + (current ? encodeFilters([current]) : "")} className={styles.filterRow}>
              <legend className="sr-only">Filter {n}</legend>
              <label>Column<select name={"fk" + n} defaultValue={current?.key ?? ""}>
                <option value="">None</option>
                {filterableColumns.map(key => <option key={key} value={key}>{columns[key].label}{filterUnit(key) ? " (" + filterUnit(key) + ")" : ""}</option>)}
              </select></label>
              <label>Limit<select name={"fo" + n} defaultValue={current?.op ?? "min"}>
                <option value="min">At least</option><option value="max">At most</option>
              </select></label>
              <label>Value<input type="number" inputMode="decimal" step="any" name={"fv" + n} defaultValue={current?.value ?? ""} /></label>
            </fieldset>;
          })}
        </details>
        <button type="submit" className="action">Apply</button>
      </form>
      {query.filters.length > 0 && <p className={styles.message} role="status">
        Your filters: {query.filters.map(describeFilter).join(" · ")} · <Link prefetch={false} href={link(query, { filters: [] })}>Clear filters</Link>
      </p>}

      {preset.unavailable ? <p className={styles.message} role="status">{preset.unavailable}</p> :
        <>
          {(!snapshot||snapshot.session!==expected) && <p className={styles.message} role="status">{snapshot?"Latest snapshot pending; showing previous successful session.":"Listings are being prepared."}</p>}
          {view.note && <p className={styles.message}>{view.note}</p>}
          {view.financial && <p className={styles.message}>{snapshot?.financialAvailable
            ? "SEC financial evidence is available as issuers complete screening. Dates refer to the latest evidence period."
            : "Stored SEC financial evidence is unavailable."}</p>}
          {view.sec && <p className={styles.message}>{snapshot?.fundamentalsSource
            ? <>Company figures: {snapshot.fundamentalsSource}{companyDataChecked ? <> · data checked <time dateTime={companyDataChecked}>{companyDataChecked}</time></> : " · check date unavailable"}. The check date is not a company filing date. These are reported accounting facts, not advice.{!!snapshot.fundamentalsWithheld&&<> {snapshot.fundamentalsWithheld.toLocaleString("en-US")} {snapshot.fundamentalsWithheld===1?"company is":"companies are"} left out of these screens because {snapshot.fundamentalsWithheld===1?"its":"their"} SEC figures look wrong this week.</>}</>
            : "SEC company figures are being prepared and refresh weekly."}</p>}
          {trendCoverage&&<p className={styles.message} role="status">{trendCoverage.status==="ready"?
            trendFilters.map(key=>columns[key].label+": "+(trendCoverage.available[key]??0).toLocaleString("en-US")+" of "+trendCoverage.total.toLocaleString("en-US")+" priced listings with verified history").join(" · "):
            "Price history scan in progress: "+trendCoverage.processed.toLocaleString("en-US")+" of "+trendCoverage.total.toLocaleString("en-US")+" priced listings checked."}</p>}
          {table.rows.length > 0 ? <div className={styles.scroll+" radar-market-table-scroll"}>
            <table className={styles.table+" radar-market-table"}>
              <caption className="sr-only">{preset.label} · {view.label}</caption>
              <thead><tr>{sortable("symbol", "Symbol")}
                {view.columns.map(key => sortable(key, columns[key].label))}
                {view.financial && <th scope="col">Evidence period</th>}
                {view.sec && <th scope="col">{view.quarter ? "SEC quarter frame" : "SEC annual frame"}</th>}
              </tr></thead>
              <tbody>{table.rows.map(row => <MarketSymbolRow key={listingKey(row)}>
                <th scope="row"><Link className="radar-market-identity" title={row.name} aria-label={row.symbol+" "+row.name} href={"/stocks/" + encodeURIComponent(row.symbol)} prefetch={false}><CompanyLogo symbol={row.symbol} size={24}/><strong>{row.symbol}</strong></Link></th>
                {view.columns.map(key => <td key={key}>{key === "phase" ? phaseDisplay(row) : valueDisplay(key, columns[key].read(row))}{key === "pe" && row.fundamentals?.pe != null && row.fundamentals.peBasis && <><br/><small className="muted">{row.fundamentals.peBasis}</small></>}</td>)}
                {view.financial && <td>{row.financial?.asOf ?? "—"}</td>}
                {view.sec && <td>{(view.quarter ? row.fundamentals?.quarter : row.fundamentals?.fiscalYear) ?? "—"}</td>}
              </MarketSymbolRow>)}</tbody>
            </table>
          </div> : <p className={styles.message} role="status">{trendWaiting?"Price history is being prepared; results wait for the full scan.":trendUnavailable?"No verified prices are available for the chosen period.":!snapshot ? "Listings are being prepared." : "No covered listings match these filters."}</p>}
        </>}

      <footer className={styles.footer}>
        <span>{trendWaiting?"Price history pending":trendUnavailable?"Price history unavailable":table.total.toLocaleString("en-US")+" matches"}{table.pages > 1 && <> · Page {table.page} of {table.pages}</>}</span>
        <nav className={styles.pagination} aria-label="Stock pages">
          {table.page > 1 && <Link className="control" prefetch={false} href={link(query, { page: table.page - 1 })}>Previous</Link>}
          {table.page < table.pages && <Link className="control" prefetch={false} href={link(query, { page: table.page + 1 })}>Next</Link>}
        </nav>
      </footer>
    </section>
    <p className="muted text-sm">SEC Exchange Catalog and Alpaca SIP daily data. Prices use split-adjusted completed sessions. A dash indicates missing evidence. Estimated traded value uses closing price × volume.</p>
  </div>;
}

