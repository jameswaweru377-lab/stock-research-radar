"use client";

import Link from "next/link";
import {formatFact,factProvenance} from "../lib/facts/format";
import {MarketFactsStrip} from "./market-facts-strip";
import { useCallback, useEffect, useState } from "react";
import { useCurrency } from "./currency";
import {formatSessionChange} from "../lib/market/display-session-change";
import {DismissibleDetails} from "./dismissible-details";
import { CompanyLogo } from "./company-logo";
import { marketSessionState } from "../lib/studio/market-session";
import { moverWindows } from "../lib/market/mover-windows";
import type { MarketMover, MarketMoversResult } from "../lib/market/alpaca-movers";

type ViewState = { result: MarketMoversResult | null; loading: boolean; error: string | null };

const time = (value: string | null) => value ? new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Nairobi", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" }).format(new Date(value)) : "Unavailable";

export function MoversControls({ query, showSpecial, onQueryChange, onShowSpecialChange, afterHours=false, onAfterHoursChange }: {
  query: string;
  showSpecial: boolean;
  onQueryChange: (value: string) => void;
  onShowSpecialChange: (value: boolean) => void;
  afterHours?:boolean;
  onAfterHoursChange?:(value:boolean)=>void;
}) {
  return <div className="terminal-movers-controls">
    <label className="terminal-movers-search">
      <span className="sr-only">Search movers</span>
      <input type="search" aria-label="Filter ranked securities" placeholder="Filter ticker or company"
        className="control terminal-theme-control" value={query} onChange={event => onQueryChange(event.target.value)}/>
    </label>
    <DismissibleDetails className="terminal-movers-filter">
      <summary className="terminal-movers-filter-trigger" aria-label="Mover filters" title="Mover filters">
        <svg aria-hidden="true" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 4h14l-5.5 6.2v4.3l-3 1.5v-5.8L3 4z"/>
        </svg>
        <span>Filter</span>
        <span className="terminal-movers-filter-chevron" aria-hidden="true">⌄</span>
      </summary>
      <div className="terminal-movers-filter-panel">
        {onAfterHoursChange&&<label className="terminal-movers-filter-option"><input type="checkbox" checked={afterHours} onChange={event=>onAfterHoursChange(event.target.checked)}/><span><strong>After hours</strong><small>Latest available delayed SIP after-hours ranking.</small></span></label>}
        <label className="terminal-movers-filter-option">
          <input type="checkbox" checked={showSpecial} onChange={event => onShowSpecialChange(event.target.checked)}/>
          <span>
            <strong>Show warrants and rights</strong>
            <small>Also includes units and securities under $1.</small>
          </span>
        </label>
      </div>
    </DismissibleDetails>
  </div>;
}

export function MoversTable({ title, rows, windowAsOf, windowFeed }: { title: string; rows: MarketMover[]; feed: "IEX" | "SIP"; windowAsOf?: string; windowFeed?: string }) {
  const { format } = useCurrency();
  const visibleWindows = moverWindows;
  return <section className="panel overflow-hidden" aria-label={title}>
    <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-3 sm:px-4">
      <h2 className="font-semibold text-sm">{title}</h2>
      {windowAsOf && <span className="muted text-xs">Windows · {windowFeed==="iex"?"IEX":windowFeed==="boats"?"Delayed overnight":"Delayed SIP"} · {time(windowAsOf)}</span>}
    </div>
    {rows.length ? <div className="studio-scroll" role="region" aria-label={title + " table"} tabIndex={0}>
      <table className="data-table market-movers-table text-xs">
        <thead><tr><th scope="col">#</th><th scope="col">Company</th><th scope="col">Price</th><th scope="col" title="Session change from the ranking feed’s previous close">Move</th>
          {visibleWindows.map(([minutes,label])=><th key={minutes} scope="col" className="text-right">{label}</th>)}
          <th>Volume vs normal</th><th>Dollar volume</th><th>Shares outstanding</th><th>News today</th><th>Gap</th><th>Spread</th><th>Sharp drop</th><th>Opening volatility</th></tr></thead>
        <tbody>{rows.map((row, index) => {
          const move=Number.isFinite(row.percentChange)?row.percentChange:null;
          const observationAt=row.observationAt;
          return <tr key={row.symbol}>
          <td className="muted tabular-nums" title={row.providerRank? "Provider overall rank "+row.providerRank:undefined}>{(title === "Extended-hours movers" || title === "After-hours movers") ? index + 1 : row.providerRank ?? index + 1}</td>
          <th scope="row" className="min-w-0">
            <Link href={`/stocks/${encodeURIComponent(row.symbol)}`} className="flex items-center gap-2 no-underline hover:underline">
              <CompanyLogo symbol={row.symbol} size={21}/>
              <span className="min-w-0"><span className="block font-semibold text-[var(--ink)]">{row.symbol}</span><span className="block max-w-full truncate text-[10px] font-normal muted">{row.name===row.symbol?"Listing details unavailable":row.name}{row.splitAdjusted ? " · split check" : ""}</span></span>
            </Link>
          </th>
          <td className="whitespace-nowrap tabular-nums">{format(row.price)}{row.observationKind==="indicative-midpoint"&&<small className="muted block">Indicative</small>}{observationAt&&<small className="muted block">{time(observationAt)}</small>}</td>
          <td className="whitespace-nowrap font-semibold tabular-nums" data-tone={move===null?undefined:move>0?"positive":move<0?"negative":undefined}>{formatSessionChange(move)}</td>
          {visibleWindows.map(([minutes]) => {
            const move = row.windowMoves?.[minutes];
            return <td key={minutes} className="text-right tabular-nums whitespace-nowrap" data-tone={move===undefined||move===0?undefined:move>0?"positive":"negative"}>{move===undefined?"—":formatSessionChange(move)}</td>;
          })}
          <td title={factProvenance(row.facts?.normalDayVolume.status==="ok"?row.facts.normalDayVolume:row.facts?.relativeVolume)}>{formatFact(row.facts?.normalDayVolume.status==="ok"?row.facts.normalDayVolume:row.facts?.relativeVolume)}</td><td title={factProvenance(row.facts?.dollarVolume)}>{formatFact(row.facts?.dollarVolume)}</td><td title={factProvenance(row.facts?.sharesOutstanding)}>{formatFact(row.facts?.sharesOutstanding)}{row.facts?.sharesOutstanding?.status==="ok"&&row.facts.sharesOutstanding.value!<10_000_000&&<small className="muted block">Small reported share count; moves can be extreme. Not float.</small>}</td><td title={factProvenance(row.facts?.news)}>{row.facts?.news?.status==="ok"?(row.facts.news.value===0?"No news found":row.facts.news.value+" matching stories"):"Unavailable"}{row.facts?.news?.links.map(item=><a className="block" key={item.url} href={item.url} target="_blank" rel="noreferrer">{item.title}</a>)}</td>

          <td title={factProvenance(row.facts?.gap)}>{formatFact(row.facts?.gap)}</td><td title={factProvenance(row.facts?.spread)}>{formatFact(row.facts?.spread)}</td>{[row.facts?.sharpDrop,row.facts?.opening].map((f,i)=><td key={i} title={factProvenance(f)}>{f?.value==null?"Unavailable":f.value?"Active":"Not seen"}</td>)}
        </tr>;})}</tbody>
      </table>
    </div> : <p className="muted p-4 text-sm">No movers match this view. <Link href="/market-analysis">Browse Markets</Link></p>}
  </section>;
}

export function MarketMovers() {
  const [side,setSide]=useState<"gainer"|"loser"|"extended"|"after-hours">("gainer");
  const [query,setQuery]=useState("");
  const [showSpecial,setShowSpecial]=useState(false);
  const afterHours=side==="after-hours";
  const extendedView = side === "extended";
  const [state, setState] = useState<ViewState>({ result: null, loading: true, error: null });
  const [windows,setWindows]=useState<MarketMoversResult|null>(null);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/market-movers" + (afterHours ? "?session=after-hours" : extendedView ? "?session=extended" : ""), { cache: "no-store", credentials: "same-origin", signal });
      const payload = await response.json() as MarketMoversResult;
      if (!response.ok && payload.status !== "unavailable") throw new Error("Market movers request failed.");
      if (signal?.aborted) return;
      setState({ result: payload, loading: false, error: null });
    } catch (error) {
      if (signal?.aborted) return;
      setState(previous => ({ ...previous, loading: false, error: error instanceof Error ? error.message : "Market movers could not refresh." }));
    }
  }, [extendedView,afterHours]);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    let lastRequest = 0;
    const tick = async () => {
      if (controller.signal.aborted || document.visibilityState !== "visible" || busy) return;
      const now = Date.now();
      const sessionState=marketSessionState(new Date(now));
      if (sessionState==="closed" && lastRequest !== 0) return;
      if (lastRequest !== 0 && (((extendedView||afterHours) && now-lastRequest<90_000) || (sessionState==="overnight" && now-lastRequest<30_000))) return;
      lastRequest = now;
      busy = true;
      try { await refresh(controller.signal); } finally { busy = false; }
    };
    void tick();
    const timer = window.setInterval(() => { void tick(); }, 10_000);
    const onVisibility = () => { if (document.visibilityState === "visible") void tick(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, [refresh, extendedView,afterHours]);

  const result = afterHours ? state.result?.scope==="after-hours-snapshot"?state.result:null : Boolean(state.result?.scope) === extendedView && state.result?.scope!=="after-hours-snapshot" ? state.result : null;
  const windowSlot = result?.source!=="Saved session listings" && !afterHours && result?.status==="ok" && result.lastUpdated ? Math.floor(Date.parse(result.lastUpdated)/300_000) : null;
  useEffect(() => {
    if (windowSlot===null || !Number.isFinite(windowSlot)) return;
    const controller = new AbortController();
    const path = "/api/market-movers?" + (extendedView ? "session=extended&" : "") + "view=windows";
    void fetch(path,{signal:controller.signal,cache:"no-store"})
      .then(response => response.ok ? response.json() as Promise<MarketMoversResult> : null)
      .then(data => { if (data && !controller.signal.aborted) setWindows(data); }).catch(() => {});
    return () => controller.abort();
  },[extendedView,windowSlot]);
  const matchingWindows = windows && Boolean(windows.scope)===extendedView && windows.lastUpdated &&
    Math.floor(Date.parse(windows.lastUpdated)/300_000)===windowSlot ? windows : null;
  const movesBySymbol = new Map([...(matchingWindows?.gainers??[]),...(matchingWindows?.losers??[])].map(row=>[row.symbol,row.windowMoves]));
  const resultAge=Date.now()-Date.parse(result?.lastUpdated??"");
  const isLive = result?.session === "regular" && result.status === "ok" && !state.error && !!result.lastUpdated && resultAge >= -5000 && resultAge <= 180_000;
  const currentSession=marketSessionState(new Date());
  const isExtendedFresh=(result?.session==="pre-market"||result?.session==="after-hours"||result?.session==="overnight")&&result.session===currentSession&&result.status==="ok"&&!state.error&&!!result.lastUpdated&&resultAge>=-5000&&resultAge<=20*60_000;
  const sessionLabel=currentSession==="regular"?"Regular":currentSession==="pre-market"?"Pre-market":currentSession==="after-hours"?"After-hours":currentSession==="overnight"?"Overnight":"Closed";
  const visibleSecurity=(row: MarketMover)=>showSpecial || (row.price>=1 &&
    !/\b(warrants?|rights?|units?)\b/i.test(row.name) &&
    (row.securityType==="common-stock" || !/[.\-](W|WS|R|RT|U)$/.test(row.symbol)));
  const gainers=(result?.gainers??[]).filter(visibleSecurity);
  const losers=(result?.losers??[]).filter(visibleSecurity);
  const rankingLabel=result?.source==="Saved session listings"?((result.session==="last-completed"?"Last completed regular session":result.session)+" · "+(result.sessionDate??"Unavailable")+" · as of "+time(result.lastUpdated)):afterHours?"After hours · 15 min delay":currentSession==="regular"?(isLive?"Regular market open":"Regular market open · latest available data"):currentSession==="closed"?"Regular market closed":sessionLabel+" · regular market closed";
  const displayed = extendedView||afterHours ? [...gainers, ...losers].sort((a, b) => Math.abs(b.percentChange)-Math.abs(a.percentChange)) : side==="gainer" ? gainers : losers;
  const selected=displayed.filter(row=>(row.symbol+" "+row.name).toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="space-y-3">
    <MarketFactsStrip context={result?.marketContext}/>
    <p className="terminal-toolbar-subtitle terminal-market-indicator" data-open={afterHours?currentSession==="after-hours":currentSession==="regular"}>{rankingLabel}</p>
    <div className="terminal-movers-toolbar">
      <div className="terminal-compact-tabs" role="group" aria-label="Mover direction">
        <button type="button" aria-pressed={side==="gainer"} onClick={()=>setSide("gainer")}>Top gainers</button>
        <button type="button" aria-pressed={side==="loser"} onClick={()=>setSide("loser")}>Top losers</button>
        <button type="button" aria-pressed={extendedView} onClick={()=>setSide("extended")}>Extended-hours movers</button>
      </div>
    </div>
    <MoversControls query={query} showSpecial={showSpecial} onQueryChange={setQuery} onShowSpecialChange={setShowSpecial} afterHours={afterHours} onAfterHoursChange={value=>setSide(value?"after-hours":"gainer")}/>
    {state.error && result?.status==="ok" && <p role="status" className="muted text-xs">Refresh failed. Showing the last retrieved ranking.</p>}
    {extendedView && !isExtendedFresh && result?.status!=="ok" ? <section className="panel p-4" role="status">
      <p className="muted text-sm">{currentSession === "regular" || currentSession === "closed"
        ? "No extended-hours session open."
        : result?.reason ?? "Waiting for extended-hours observations."}</p>
      <Link className="terminal-paper-trade mt-3" href="/market-analysis?mode=extended">Browse extended-hours listings</Link>
    </section> : result?.status === "ok" ? <>
      <MoversTable title={afterHours?"After-hours movers":extendedView?"Extended-hours movers":side==="gainer"?"Top gainers":"Top losers"} rows={selected.map(row=>({...row,windowMoves:movesBySymbol.get(row.symbol)}))} feed={result.feed} windowAsOf={matchingWindows?.windowAsOf} windowFeed={matchingWindows?.windowFeed}/>
    </> : <section className="panel p-4" role="status">
      {state.loading ? <div className="radar-skeleton" aria-label="Loading market movers"/> : <p className="font-semibold text-sm">Market movers unavailable</p>}
      {!state.loading && <p className="muted mt-1 text-sm">{result?.reason ?? state.error}</p>}
      {!state.loading && <button type="button" className="control mt-3" onClick={() => void refresh()}>Retry</button>}
    </section>}
  </div>;
}
