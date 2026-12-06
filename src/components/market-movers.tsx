"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useCurrency } from "./currency";
import { CompanyLogo } from "./company-logo";
import { marketSessionState } from "../lib/studio/market-session";
import type { MarketMover, MarketMoversResult } from "../lib/market/alpaca-movers";

type ViewState = { result: MarketMoversResult | null; loading: boolean; error: string | null };
const percent = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
const compact = (value: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const time = (value: string | null) => value ? new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Nairobi", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" }).format(new Date(value)) : "Unavailable";

function MoversTable({ title, rows, feed }: { title: string; rows: MarketMover[]; feed: "IEX" | "SIP" }) {
  const { format } = useCurrency();
  return <section className="panel overflow-hidden" aria-label={title}>
    <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-3 sm:px-4">
      <h2 className="font-semibold text-sm">{title}</h2>
      <span className="muted text-xs">{rows.length} securities</span>
    </div>
    {rows.length ? <div className="studio-scroll" role="region" aria-label={title + " table"} tabIndex={0}>
      <table className="data-table market-movers-table text-xs">
        <colgroup><col style={{width:"7%"}}/><col style={{width:feed==="SIP"?"48%":"32%"}}/><col style={{width:"20%"}}/>{feed==="IEX"&&<><col style={{width:"13%"}}/><col style={{width:"15%"}}/></>}<col style={{width:feed==="SIP"?"25%":"13%"}}/></colgroup>
        <thead><tr><th scope="col">#</th><th scope="col">Company</th><th scope="col" className="text-right">Price</th>{feed==="IEX"&&<><th scope="col" className="text-right">IEX Vol.</th><th scope="col" className="text-right">Turnover</th></>}<th scope="col" className="text-right">Move</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.symbol}>
          <td className="muted tabular-nums" title={row.providerRank? "Provider overall rank "+row.providerRank:undefined}>{title === "Extended-hours movers" ? index + 1 : row.providerRank ?? index + 1}</td>
          <th scope="row" className="min-w-0">
            <Link href={`/chart/${encodeURIComponent(row.symbol)}`} className="flex items-center gap-2 no-underline hover:underline">
              <CompanyLogo symbol={row.symbol} size={21}/>
              <span className="min-w-0"><span className="block font-semibold text-[var(--ink)]">{row.symbol}</span><span className="block max-w-full truncate text-[10px] font-normal muted">{row.name===row.symbol?"Listing details unavailable":row.name}{row.splitAdjusted ? " · split check" : ""}</span></span>
            </Link>
          </th>
          <td className="whitespace-nowrap text-right tabular-nums">{format(row.price)}{row.observationKind==="indicative-midpoint"&&<small className="muted block">Indicative</small>}{row.observationAt&&<small className="muted block">{time(row.observationAt)}</small>}</td>
          {feed==="IEX"&&<><td className="whitespace-nowrap text-right tabular-nums">{row.volume===null?"N/A":compact(row.volume)}</td>
          <td className="whitespace-nowrap text-right tabular-nums">{row.turnover===null?"N/A":format(row.turnover)}</td></>}
          <td className="whitespace-nowrap text-right font-semibold tabular-nums" data-tone={row.percentChange >= 0 ? "positive" : "negative"}>{percent(row.percentChange)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="muted p-4 text-sm">No verified movers for this side of the market.</p>}
  </section>;
}

export function MarketMovers() {
  const [side,setSide]=useState<"gainer"|"loser"|"extended">("gainer");
  const [query,setQuery]=useState("");
  const [scope,setScope]=useState<"common"|"all">("common");
  const extendedView = side === "extended";
  const [state, setState] = useState<ViewState>({ result: null, loading: true, error: null });
  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/market-movers" + (extendedView ? "?session=extended" : ""), { cache: "no-store", credentials: "same-origin", signal });
      const payload = await response.json() as MarketMoversResult;
      if (!response.ok && payload.status !== "unavailable") throw new Error("Market movers request failed.");
      if (signal?.aborted) return;
      setState({ result: payload, loading: false, error: null });
    } catch (error) {
      if (signal?.aborted) return;
      setState(previous => ({ ...previous, loading: false, error: error instanceof Error ? error.message : "Market movers could not refresh." }));
    }
  }, [extendedView]);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    let lastRequest = 0;
    const tick = async () => {
      if (controller.signal.aborted || document.visibilityState !== "visible" || busy) return;
      const now = Date.now();
      const sessionState=marketSessionState(new Date(now));
      if (sessionState==="closed" && lastRequest !== 0) return;
      if (lastRequest !== 0 && ((extendedView && now-lastRequest<90_000) || (sessionState==="overnight" && now-lastRequest<30_000))) return;
      lastRequest = now;
      busy = true;
      try { await refresh(controller.signal); } finally { busy = false; }
    };
    void tick();
    const timer = window.setInterval(() => { void tick(); }, 10_000);
    const onVisibility = () => { if (document.visibilityState === "visible") void tick(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, [refresh, extendedView]);

  const result = Boolean(state.result?.scope) === extendedView ? state.result : null;
  const resultAge=Date.now()-Date.parse(result?.lastUpdated??"");
  const isLive = result?.session === "regular" && result.status === "ok" && !state.error && !!result.lastUpdated && resultAge >= -5000 && resultAge <= 180_000;
  const currentSession=marketSessionState(new Date());
  const isExtendedFresh=(result?.session==="pre-market"||result?.session==="after-hours"||result?.session==="overnight")&&result.session===currentSession&&result.status==="ok"&&!state.error&&!!result.lastUpdated&&resultAge>=-5000&&resultAge<=20*60_000;
  const sessionLabel=currentSession==="regular"?"Regular":currentSession==="pre-market"?"Pre-market":currentSession==="after-hours"?"After-hours":currentSession==="overnight"?"Overnight":"Closed";
  const coverage = result?.coverage;
  const common=result?.commonStocks;
  const gainers=scope==="common"?common?.gainers??[]:result?.gainers??[];
  const losers=scope==="common"?common?.losers??[]:result?.losers??[];
  const displayed = extendedView ? [...gainers, ...losers].sort((a, b) => Math.abs(b.percentChange)-Math.abs(a.percentChange)) : side==="gainer" ? gainers : losers;
  const selected=displayed.filter(row=>(row.symbol+" "+row.name).toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="space-y-3">
    <div className="terminal-tab-strip" role="group" aria-label="Mover direction">
      <button type="button" aria-pressed={side==="gainer"} onClick={()=>setSide("gainer")}>Top gainers</button>
      <button type="button" aria-pressed={side==="loser"} onClick={()=>setSide("loser")}>Top losers</button>
      <Link href="/market-analysis?mode=history&list=active">Volume screen</Link>
      <button type="button" aria-pressed={extendedView} onClick={()=>setSide("extended")}>Extended-hours movers</button>
    </div>
    <section className="panel flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex h-2 w-2 rounded-full ${isLive ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden="true"/>
          <strong className="text-sm">{isLive ? "Today's regular session" : isExtendedFresh ? (result?.session==="pre-market"?"Pre-market ranking":result?.session==="after-hours"?"After-hours ranking":"Overnight ranking") : result?.session === "last-completed" ? "Last completed US session" : result?.status==="ok"?"Last retrieved ranking":"Connecting to market screener"}</strong>
          <span className="badge" data-status={isLive ? "ok" : result?.status === "unavailable" ? "unavailable" : "delayed"}>{isLive ? (result?.feed==="SIP"?"SIP consolidated ranking":"IEX-only ranking") : isExtendedFresh ? (result?.scope?"Ranked candidates":result?.session==="overnight"?"Overnight ranking":"Extended-hours SIP") : result?.status === "unavailable" ? "Unavailable" : "Last available"}</span>
        </div>
        <p className="muted mt-1 text-xs">{result?.sessionDate && <time dateTime={result.sessionDate}>{result.sessionDate} · </time>}Provider ranking as of: {time(result?.lastUpdated ?? null)} · Checked: {time(result?.checkedAt ?? null)}</p>
        {result?.feed==="IEX" && coverage && <p className="muted mt-1 text-xs">{coverage.freshTrades.toLocaleString("en-US")} fresh trades from {coverage.eligibleCommonStocks.toLocaleString("en-US")} eligible common stocks · {coverage.staleOrInvalid.toLocaleString("en-US")} stale or invalid · {coverage.missingSnapshots.toLocaleString("en-US")} missing snapshots · {coverage.splitAdjustedStocks.toLocaleString("en-US")} split-adjusted</p>}
      </div>
      <div className="text-right">
        <p className="font-semibold text-sm tabular-nums">{extendedView ? "90-second refresh" : "10-second refresh"}</p>
        <p className="muted text-xs">{extendedView ? "Extended snapshots" : "Provider ranking cached 15s"}</p>
      </div>
    </section>

    {state.error&&result?.status==="ok"&&<p role="status" className="muted text-xs">Refresh failed. The last retrieved ranking is shown with its provider timestamp; it is not labeled live.</p>}
    {extendedView && !isExtendedFresh ? <section className="panel p-4" role="status">
      <h2 className="font-semibold text-sm">Extended-hours movers</h2>
      <p className="muted mt-1 text-sm">{currentSession === "regular" || currentSession === "closed"
        ? "Available during pre-market, after-hours or overnight trading when Alpaca publishes a ranking."
        : result?.reason ?? "Waiting for fresh observations for this extended session."}</p>
      <Link className="terminal-paper-trade mt-3" href="/market-analysis?mode=extended">Browse extended-hours listings</Link>
    </section> : result?.status === "ok" ? <>
      <div className="terminal-market-status">
        <span>Session · {sessionLabel}</span>
        <span>{gainers.length} gainers</span>
        <span>{losers.length} losers</span>
        <span>{gainers.filter(row=>row.percentChange>=20).length} up 20% or more among ranked gainers</span>
      </div>
      <section className="panel p-3">
        <div role="group" aria-label="Ranking scope" className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={scope==="common"} onClick={()=>setScope("common")} className={"control "+(scope==="common"?"border-[var(--accent)] font-semibold":"")}>Common stocks</button>
          <button type="button" aria-pressed={scope==="all"} onClick={()=>setScope("all")} className={"control "+(scope==="all"?"border-[var(--accent)] font-semibold":"")}>All listed securities</button>
        </div>
        <p className="muted mt-2 text-xs">{extendedView?"Fresh snapshots of up to 100 recent ranked candidates. Change uses Alpaca’s reference close.":scope==="common"?"Verified common/ordinary shares from up to 50 consolidated gainers and 50 losers; Momentum Radar prioritizes these gainers. Unclassified instruments are excluded.":"Provider top 50 per side, including warrants and ETFs."}</p>
        {scope==="common"&&common?.status==="ready"&&<p className="muted mt-1 text-xs">{common.gainerCandidates} gainer candidates · {common.loserCandidates} loser candidates · {common.unknownGainers+common.unknownLosers} unclassified · fewer than fifty are shown if fifty cannot be verified.</p>}
      </section>
      {scope==="common"&&common?.status!=="ready"?<section className="panel p-4" role="status"><p className="font-semibold">Common-stock ranking unavailable</p><p className="muted text-sm">{common?.reason??"Listing classification unavailable."} The unfiltered ranking remains available.</p></section>: <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)]">
          <input type="search" aria-label="Filter ranked stocks" placeholder="Filter ticker or company" className="control terminal-theme-control w-full sm:w-64" value={query} onChange={event=>setQuery(event.target.value)}/>
        </div>
        <MoversTable title={extendedView?"Extended-hours movers":side==="gainer"?"Top gainers":"Top losers"} rows={selected} feed={result.feed}/>
      </div>}
      <p className="muted px-1 text-xs">{extendedView?"Delayed SIP trades and indicative overnight quotes may be used. Observation times appear beside prices.":result.feed==="SIP"?"Alpaca consolidated SIP screener order and split-adjusted price changes. The common-stock view excludes warrants, funds, rights and unclassified names; it is bounded to the provider’s top 50 per side. Volume/turnover are not supplied by this endpoint. Rankings update at the provider’s cadence, not on every trade.":"IEX-only scan; not a consolidated-market ranking."} A mover ranking is descriptive, not an investment recommendation.</p>
    </> : <section className="panel p-4" role="status">
      <p className="font-semibold text-sm">{state.loading ? "Loading the consolidated US market screener..." : "Live market movers unavailable"}</p>
      <p className="muted mt-1 text-sm">{result?.reason ?? state.error ?? "Waiting for the market-data service."}</p>
      {state.error && <button type="button" className="control mt-3" onClick={() => void refresh()}>Retry now</button>}
    </section>}
  </div>;
}
