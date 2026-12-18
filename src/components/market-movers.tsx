"use client";

import {shortCompanyName} from "../lib/market/company-name";
import Link from "next/link";
import {LoadingSkeleton} from "./loading-skeleton";
import { useReady } from "./use-ready";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {formatFact,factProvenance} from "../lib/facts/format";
import {jumpFadeNote,riskNotes} from "../lib/facts/mover-risk";
import {useSessionQuoteReading} from "./use-session-quotes";
import {useWhyScan,type WhyTag} from "./use-why-scan";
import {isMultipliedFund} from "../lib/market/multiplied-fund";
import {likelyDataError} from "../lib/market/mover-data-check";
import {readableAsOf} from "./market-facts-strip";
import {MoverInstrument, MoverSessionContext} from "./mover-reference-workspace";
import {purposes} from "./page-purpose";
import {useWatchlist,toggleWatchlist} from "../lib/use-watchlist";
import { useCurrency } from "./currency";
import {formatSessionChange} from "../lib/market/display-session-change";
import {DismissibleDetails} from "./dismissible-details";
import { CompanyLogo } from "./company-logo";
import { marketSessionState } from "../lib/studio/market-session";
import { useMoveShapesReading } from "./use-move-shapes";
import { moverWindows, type MoverWindow } from "../lib/market/mover-windows";
import type { MarketMover, MarketMoversResult } from "../lib/market/alpaca-movers";
import {worthKnowing,type EarningsSoon} from "../lib/market/worth-knowing";
import {WorthKnowingCard} from "./worth-knowing-card";

const compact = (value: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
/** Company size: price × shares the company reported to the SEC (an estimate, not float-adjusted). */
export const marketCap=(row:MarketMover)=>row.facts?.sharesOutstanding?.status==="ok"&&row.facts.sharesOutstanding.value&&row.price>0?row.facts.sharesOutstanding.value*row.price:null;
const sizeWord=(cap:number)=>cap<50e6?"tiny":cap<300e6?"micro":cap<2e9?"small":cap<10e9?"mid":"large";
type ViewState = { result: MarketMoversResult | null; loading: boolean; error: string | null };

const time = (value: string | null) => value ? new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Nairobi", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" }).format(new Date(value)) : "Unavailable";

export function MoversControls({ query, showSpecial, onQueryChange, onShowSpecialChange, afterHours=false, onAfterHoursChange, showSuspect=false, onShowSuspectChange, hideSearch=false }: {
  query: string;
  showSpecial: boolean;
  hideSearch?:boolean;
  showSuspect?: boolean;
  onShowSuspectChange?: (value: boolean) => void;
  onQueryChange: (value: string) => void;
  onShowSpecialChange: (value: boolean) => void;
  afterHours?:boolean;
  onAfterHoursChange?:(value:boolean)=>void;
}) {
  return <div className="terminal-movers-controls">
    {!hideSearch&&<label className="terminal-movers-search">
      <span className="sr-only">Search movers</span>
      <input type="search" aria-label="Filter ranked securities" placeholder="Filter ticker or company"
        className="control terminal-theme-control" value={query} onChange={event => onQueryChange(event.target.value)}/>
    </label>}
    <DismissibleDetails className="terminal-movers-filter">
      <summary className="terminal-movers-filter-trigger" aria-label="Mover filters" title="Mover filters">
        <svg aria-hidden="true" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 4h14l-5.5 6.2v4.3l-3 1.5v-5.8L3 4z"/>
        </svg>
        <span>Filters</span>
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
        {onShowSuspectChange&&<label className="terminal-movers-filter-option">
          <input type="checkbox" checked={showSuspect} onChange={event => onShowSuspectChange(event.target.checked)}/>
          <span>
            <strong>Show likely data errors</strong>
            <small>Huge moves on little money traded, or over 10× in a day. Usually a split the feed missed.</small>
          </span>
        </label>}
      </div>
    </DismissibleDetails>
  </div>;
}

// Under each price only the clock time is needed; the date is added when it is not today (Nairobi).
const rowTime = (value: string) => { const at=new Date(value),day=(d:Date)=>new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short"}).format(d); return (day(at)===day(new Date())?"":day(at)+" ")+new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(at); };

type SortKey="symbol"|"price"|"move"|"volume"|"turnover"|"rvol"|"size"|MoverWindow;
/** Click-to-sort for every column; rows without a value always go last. */
export function sortMoverRows(rows:MarketMover[],sort:{key:SortKey;dir:"asc"|"desc"}|null){
  if(!sort)return rows;
  const value=(row:MarketMover):number|string|null=>{
    const k=sort.key;
    if(k==="symbol")return row.symbol;
    const v=k==="price"?row.price:k==="move"?row.percentChange:k==="volume"?row.volume:k==="turnover"?row.turnover:k==="rvol"?(row.facts?.relativeVolume?.status==="ok"?row.facts.relativeVolume.value:null):k==="size"?marketCap(row):row.windowMoves?.[k];
    return typeof v==="number"&&Number.isFinite(v)?v:null;
  };
  const sign=sort.dir==="asc"?1:-1;
  return [...rows].sort((a,b)=>{const x=value(a),y=value(b);if(x===null)return y===null?0:1;if(y===null)return -1;
    return (typeof x==="string"?x.localeCompare(String(y)):x-(y as number))*sign;});
}

/** Usual traded value per day: today's volume ÷ its share of a normal day, × price (extended sessions),
 * else today's volume ÷ volume-vs-normal × price. Null when neither is known. */
const normalDollars=(row:MarketMover)=>{
  const f=row.facts,vol=f?.volume?.status==="ok"?f.volume.value:row.volume;
  if(vol==null||!(vol>0)||!(row.price>0))return null;
  if(f?.normalDayVolume?.status==="ok"&&f.normalDayVolume.value)return vol/(f.normalDayVolume.value/100)*row.price;
  if(f?.relativeVolume?.status==="ok"&&f.relativeVolume.value)return vol/f.relativeVolume.value*row.price;
  return null;
};
const rvol=(row:MarketMover)=>row.facts?.relativeVolume?.status==="ok"&&row.facts.relativeVolume.value!=null?row.facts.relativeVolume.value:null;
function WhyBox({tag}:{tag:WhyTag}){
  return <span className="why-box" data-kind={tag.kind} title={tag.detail}>{tag.label}</span>;
}
function whyCell(row:MarketMover,tag?:WhyTag){
  const filings=row.facts?.risk?.recent??[],news=row.facts?.news?.status==="ok"?row.facts.news.links:[];
  if(!filings.length&&!news.length){
    if(tag&&tag.kind!=="unknown")return <WhyBox tag={tag}/>;
    return row.facts?.risk||row.facts?.news?.status==="ok"?<span className="muted" title="No SEC filing since the previous trading day and no news found today">No reason found</span>:"—";
  }
  return <span className="flex flex-col gap-0.5">
    {filings.slice(0,2).map(f=>f.url?<a key={f.url} className="studio-link" href={f.url} target="_blank" rel="noopener noreferrer" title={f.form+" filed "+f.date+" (SEC)"}>{f.label} ↗</a>:<span key={f.form+f.date}>{f.label}</span>)}
    {news.slice(0,1).map(item=><a className="studio-link" key={item.url} href={item.url} target="_blank" rel="noreferrer" title={item.title} aria-label={row.symbol+" news: "+item.title}>News ↗</a>)}
  </span>;
}
/** Briefly tints the cell green or red when its price changes, so a live list visibly moves. */
function FlashOnChange({value}:{value:number}){
  const [dir,setDir]=useState<"up"|"down"|null>(null);
  const last=useRef(value);
  useEffect(()=>{
    if(last.current===value)return;
    const next=value>last.current?"up":"down";last.current=value;
    setDir(next);const t=window.setTimeout(()=>setDir(null),1200);return()=>window.clearTimeout(t);
  },[value]);
  return dir?<i className="price-flash" data-dir={dir} aria-hidden="true"/>:null;
}
/** 3 = most serious (deep red) … 1 = a caution (yellow). */
const riskLevel=(kind:string)=>kind==="data"||kind==="delisting"?3:kind==="reverse-split"||kind==="sale"||kind==="few-shares"||kind==="loss"?2:1;
export function MoversTable({ title, rows, feed, windowAsOf, windowFeed, selectedSymbol, onSelect, spyChange, whyTags }: { whyTags?: Record<string,WhyTag>; spyChange?: number | null; title: string; rows: MarketMover[]; feed: "IEX" | "SIP"; windowAsOf?: string; windowFeed?: string; selectedSymbol?: string; onSelect?: (symbol:string)=>void }) {
  const { format, currency, rate } = useCurrency();
  const { shapes, waiting: shapesWaiting } = useMoveShapesReading();
  const savedSymbols=useWatchlist();
  const [watchlistMessage,setWatchlistMessage]=useState("");
  const shortMoney=(value:number)=>currency!=="KES"?"$"+compact(value):rate?"KSh "+compact(value*rate.rate):format(value);
  const visibleWindows = moverWindows.filter(([minutes]) => ![5, 30, 60].includes(minutes));
  // Filings and news are often not there yet: those two columns appear only once they have something to show.
  const showFacts=!!onSelect||rows.some(row=>row.facts);
  const [sort,setSort]=useState<{key:SortKey;dir:"asc"|"desc"}|null>(null);
  const sorted=useMemo(()=>sortMoverRows(rows,sort),[rows,sort]);
  const header=(key:SortKey,label:string,extra="",title?:string)=>{
    const active=sort?.key===key;
    return <th scope="col" className={extra} title={title} aria-sort={active?(sort!.dir==="asc"?"ascending":"descending"):"none"}>
      <button type="button" className="movers-sort" onClick={()=>setSort(active&&sort!.dir==="desc"?{key,dir:"asc"}:active&&sort!.dir==="asc"?null:{key,dir:"desc"})}>
        {label}<span aria-hidden="true">{active?(sort!.dir==="desc"?" ↓":" ↑"):""}</span>
      </button></th>;
  };
  return <section className="panel overflow-hidden" aria-label={title}>
    <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-3 sm:px-4">
      <h2 className="font-semibold text-sm">{title}</h2>
      {windowAsOf && <span className="muted text-xs">Windows · {windowFeed==="iex"?"Live":windowFeed==="boats"?"Delayed overnight":"15-min delayed"} · {readableAsOf(windowAsOf)}</span>}
    </div>
    {shapesWaiting&&rows.length>0&&<p className="muted text-xs mover-shape-wait" role="status" style={{margin:0,padding:"6px 16px"}}>Steady / Choppy / Spike / Faded tags start about 45 minutes after the open: they need 30 minutes of trading and the data is 15 minutes delayed.</p>}
    {rows.length ? <div className="studio-scroll" role="region" aria-label={title + " table"} tabIndex={0}>
      <table className="data-table market-movers-table text-xs">
        <thead><tr><th scope="col">#</th>{header("symbol","Company")}{header("price","Price")}{header("move","Move","","Session change from the ranking feed’s previous close")}
          {visibleWindows.map(([minutes,label])=><Fragment key={minutes}>{header(minutes,label,"text-right")}</Fragment>)}
          {feed==="IEX"&&<>{header("volume","Vol.","text-right","Shares traded on IEX only")}{header("turnover","Turnover","text-right")}</>}{showFacts&&<>{header("rvol","Vol. vs normal","text-right","Today's volume compared with the usual volume by this time of day")}{header("size","Size","","Company value: price × shares reported to the SEC (estimate)")}<th scope="col" title="SEC filings since the previous trading day, and today's news">Why</th><th scope="col" title="Warnings from SEC filings and corporate actions. Notes, not advice.">Risks</th></>}{onSelect&&<th scope="col"><span className="sr-only">Watchlist</span></th>}</tr></thead>
        <tbody>{sorted.map((row, index) => {
          const move=Number.isFinite(row.percentChange)?row.percentChange:null;
          const observationAt=row.observationAt;
          return <tr key={row.symbol} data-selected={selectedSymbol===row.symbol||undefined} data-vs-market={move===null||spyChange==null||!Number.isFinite(spyChange)?undefined:(move-spyChange).toFixed(2)}>
          <td className="muted tabular-nums" title={row.providerRank? "Provider overall rank "+row.providerRank:undefined}>{(title === "Extended-hours movers" || title === "After-hours movers" || /\)$/.test(title)) ? index + 1 : row.providerRank ?? index + 1}</td>
          <th scope="row" className="min-w-0"><div className="mover-row-identity">
            <Link href={`/stocks/${encodeURIComponent(row.symbol)}`} title={row.name} className="flex items-center gap-2 no-underline hover:underline">
              <CompanyLogo symbol={row.symbol} size={21}/>
              <span className="min-w-0"><span className="block font-semibold text-[var(--ink)]">{row.symbol}{shapes[row.symbol]&&<span className="steady-score shape-box ml-1" data-kind={shapes[row.symbol].kind} title={shapes[row.symbol].note}><small>{shapes[row.symbol].label}</small></span>}</span></span>
            </Link>
            {onSelect&&<button className="mover-row-preview" type="button" aria-label={"Preview "+row.symbol+" chart"} title={"Preview "+row.symbol} onClick={()=>onSelect(row.symbol)}><svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 16V4m0 12h14M5 12l4-5 3 3 5-6"/></svg></button>}</div>
          </th>
          <td className="whitespace-nowrap tabular-nums"><FlashOnChange value={row.price}/>{format(row.price)}{row.observationKind==="indicative-midpoint"&&<small className="muted block">Indicative</small>}{observationAt&&<small className="muted block" title={time(observationAt)}>{rowTime(observationAt)}</small>}</td>
          <td className="whitespace-nowrap font-semibold tabular-nums" data-tone={move===null?undefined:move>0?"positive":move<0?"negative":undefined}>{formatSessionChange(move)}</td>
          {visibleWindows.map(([minutes]) => {
            const move = row.windowMoves?.[minutes];
            return <td key={minutes} className="text-right tabular-nums whitespace-nowrap" data-tone={move===undefined||move===0?undefined:move>0?"positive":"negative"}>{move===undefined?"—":formatSessionChange(move)}</td>;
          })}
          {feed==="IEX"&&<><td className="whitespace-nowrap text-right tabular-nums">{row.volume===null?"N/A":compact(row.volume)}</td>
          <td className="whitespace-nowrap text-right tabular-nums" title={row.turnover===null?undefined:format(row.turnover)}>{row.turnover===null?"N/A":shortMoney(row.turnover)}</td></>}
          {showFacts&&<><td className="whitespace-nowrap text-right tabular-nums" title={factProvenance(row.facts?.relativeVolume)} data-tone={rvol(row)!==null&&rvol(row)!>=3?"positive":undefined}>{rvol(row)===null?"—":rvol(row)!.toFixed(rvol(row)!<10?1:0)+"×"}</td>
          <td className="whitespace-nowrap tabular-nums" title={row.facts?.sharesOutstanding?.status==="ok"?formatFact(row.facts.sharesOutstanding)+" · "+factProvenance(row.facts.sharesOutstanding):undefined}>{(()=>{const cap=marketCap(row);return cap===null?"—":<>{shortMoney(cap)}<small className="muted block">{sizeWord(cap)}</small></>;})()}</td>
          <td className="mover-why">{whyCell(row,whyTags?.[row.symbol])}</td>
          <td className="mover-risks">{(()=>{const fade=jumpFadeNote(move,normalDollars(row),marketCap(row));const dataIssue=likelyDataError(row);const notes=[...(dataIssue?[{kind:"data" as const,label:"Check: likely data error",detail:"This move is probably not real: "+dataIssue+"."}]:[]),...(fade?[fade]:[]),...riskNotes(row.facts?.risk,row.facts?.sharesOutstanding?.status==="ok"?row.facts.sharesOutstanding.value:null,marketCap(row))];
            return notes.length?notes.map(n=>{const level=riskLevel(n.kind),text=n.label+". "+n.detail;return n.url?<a key={n.kind} className="risk-icon" data-level={level} href={n.url} target="_blank" rel="noopener noreferrer" title={text} aria-label={n.label}>⚠</a>:<span key={n.kind} className="risk-icon" data-level={level} title={text} aria-label={n.label}>⚠</span>;}):row.facts?.risk?<span className="muted">None found</span>:"—";})()}</td></>}
          {onSelect&&<td><button type="button" className="mover-table-star" aria-pressed={savedSymbols.includes(row.symbol)} aria-label={(savedSymbols.includes(row.symbol)?"Remove ":"Add ")+row.symbol+(savedSymbols.includes(row.symbol)?" from":" to")+" watchlist"} onClick={async()=>setWatchlistMessage(await toggleWatchlist(row.symbol))}>{savedSymbols.includes(row.symbol)?"★":"☆"}</button></td>}
        </tr>;})}</tbody>
      </table>
    </div> : <p className="muted p-4 text-sm">No movers match this view. <Link href="/market-analysis">Browse Markets</Link></p>}{watchlistMessage&&<p role="alert" className="muted p-2">{watchlistMessage}</p>}
  </section>;
}

export type MoverHours="today"|"extended"|"after-hours";
/** Which tab Movers opens on: After hours from 16:00 to 20:00 New York time, Outside hours overnight and before the open, else Today. */
export const openingHours=(phase:ReturnType<typeof marketSessionState>):MoverHours=>phase==="after-hours"?"after-hours":phase==="pre-market"||phase==="overnight"?"extended":"today";
const moversTitle=(hours:MoverHours,side:"up"|"down"|"both")=>{
  const where=hours==="after-hours"?"After hours":"Outside hours";
  if(side==="both")return hours==="today"?"Biggest moves (Today)":hours==="after-hours"?"After-hours movers":"Extended-hours movers";
  return (side==="up"?"Top gainers":"Top losers")+(hours==="today"?"":" ("+where+")");
};

/** strongDown and earnings come from the server page: the saved Strong but down list and report dates in the next week. */
export function MarketMovers({strongDown=[],earnings={}}:{strongDown?:readonly string[];earnings?:EarningsSoon}={}) {
  const [pickedHours,setHours]=useState<MoverHours|null>(null);
  const [direction,setDirection]=useState<"up"|"down"|"both"|null>(null);
  const ready=useReady();
  const [phaseNow,setPhaseNow]=useState(()=>marketSessionState(new Date()));
  useEffect(()=>{const id=window.setInterval(()=>setPhaseNow(marketSessionState(new Date())),20_000);return()=>window.clearInterval(id);},[]);
  // The page opens on whatever New York is doing now, and follows it until a tab is picked.
  const hours=pickedHours??(ready?openingHours(phaseNow):"today");
  const side=direction??(hours==="today"?"up":"both");
  const [query,setQuery]=useState("");
  const [picked,setSymbol]=useState<string|null>(null);
  const [listView,setListView]=useState<"movers"|"active"|"volume"|"unusual">("movers");
  const [showSpecial,setShowSpecial]=useState(false);
  const [showSuspect,setShowSuspect]=useState(false);
  const [hideMultiplied,setHideMultiplied]=useState(false);
  const [reasonOnly,setReasonOnly]=useState(false);
  const afterHours=hours==="after-hours";
  const extendedView = hours === "extended";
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
    if(!ready)return;
    const controller = new AbortController();
    let busy = false;
    let lastRequest = 0;
    const tick = async (manual=false) => {
      if (controller.signal.aborted || document.visibilityState !== "visible" || busy) return;
      const now = Date.now();
      const sessionState=marketSessionState(new Date(now));
      if(manual&&lastRequest!==0&&now-lastRequest<2000)return;
      if (!manual&&sessionState==="closed" && lastRequest !== 0) return;
      if (!manual&&lastRequest !== 0 && (((extendedView||afterHours) && now-lastRequest<20_000) || (sessionState==="overnight" && now-lastRequest<30_000))) return;
      lastRequest = now;
      busy = true;
      try { await refresh(controller.signal); } finally { busy = false; }
    };
    void tick();
    const timer = window.setInterval(() => { void tick(); }, 5_000);
    const onVisibility = () => { if (document.visibilityState === "visible") void tick(); };
    const onManualRefresh=()=>void tick(true);
    document.addEventListener("visibilitychange", onVisibility);window.addEventListener("radar:refresh-movers",onManualRefresh);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisibility);window.removeEventListener("radar:refresh-movers",onManualRefresh); };
  }, [refresh, extendedView,afterHours,ready]);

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
  const suspect=(row:MarketMover)=>!showSuspect&&likelyDataError(row)!==null;
  const shown=(rows:MarketMover[])=>rows.filter(visibleSecurity);
  const hiddenSuspect=[...shown(result?.gainers??[]),...shown(result?.losers??[])].filter(suspect);
  const clean=(rows:MarketMover[]|undefined)=>shown(rows??[]).filter(row=>!suspect(row)),wanted=(row:MarketMover)=>!hideMultiplied||!isMultipliedFund(row.name);
  const allGainers=clean(result?.gainers),allLosers=clean(result?.losers),multiplied=[...allGainers,...allLosers].filter(row=>isMultipliedFund(row.name)).length;
  const checked=[...allGainers.filter(wanted).slice(0,25),...allLosers.filter(wanted).slice(0,25)].map(row=>row.symbol);
  const whyTags=useWhyScan(checked,useWatchlist());
  const keep=(row:MarketMover)=>wanted(row)&&(!reasonOnly||hasReason(row,whyTags[row.symbol]));
  const gainers=allGainers.filter(keep),losers=allLosers.filter(keep);
  const rankingLabel=result?.source==="Saved session listings"?((result.session==="last-completed"?"Last completed regular session":result.session)+" · "+(result.sessionDate??"Unavailable")+" · as of "+time(result.lastUpdated)):afterHours?"After hours · 15 min delay":currentSession==="regular"?(isLive?"Regular market open":"Regular market open · latest available data"):currentSession==="closed"?"Regular market closed":sessionLabel+(result?.source.endsWith("15 min delay")?" · 15 min delay, as of "+time(result.lastUpdated):"")+" · regular market closed";
  const displayed = side==="both" ? [...gainers, ...losers].sort((a, b) => Math.abs(b.percentChange)-Math.abs(a.percentChange)) : side==="up" ? gainers : losers;
  const candidates=listView==="movers"?displayed:[...new Map([...gainers,...losers].map(row=>[row.symbol,row])).values()];
  const metric=(row:MarketMover)=>listView==="active"?row.turnover:listView==="volume"?row.volume:rvol(row);
  const ordered=listView==="movers"?candidates:candidates.filter(row=>metric(row)!==null&&Number.isFinite(metric(row))).sort((a,b)=>metric(b)!-metric(a)!);
  const selected=ordered.filter(row=>(row.symbol+" "+row.name).toLowerCase().includes(query.trim().toLowerCase()));
  const spyLive=useSessionQuoteReading(["SPY"],5_000).quotes.SPY?.changePercent;
  const spyChange=spyLive!==undefined&&Number.isFinite(spyLive)?spyLive:result?.marketContext?.spy?.value??null;
  const symbol=picked??gainers[0]?.symbol??displayed[0]?.symbol??null;
  const currentRow=[...gainers,...losers].find(row=>row.symbol===symbol);
  const choose=(next:string)=>{setSymbol(next);document.getElementById("closer-look")?.scrollIntoView({block:"start"});};
  return <div className="d-stack movers-page">
    <div className="d-col" style={{gap:28}}>
    <header className="d-between" style={{alignItems:"center"}}>
      <div className="d-col" style={{gap:10}}><h1 className="d-h1">Who jumped and who fell</h1><p className="d-lede">The biggest moves right now, and the reason when we found one.{result&&" "+rankingLabel.replace(/ · /g,", ")+"."}</p></div>
      <div className="d-row" style={{gap:8,alignItems:"center"}}><div className="d-tabs" role="group" aria-label="Which hours">{([["today","Today"],["extended","Outside hours"],["after-hours","After hours"]] as const).map(([value,label])=><button key={value} type="button" aria-pressed={hours===value} onClick={()=>setHours(value)}>{label}</button>)}</div>
      <MoversControls query={query} showSpecial={showSpecial} onQueryChange={setQuery} onShowSpecialChange={setShowSpecial} showSuspect={showSuspect} onShowSuspectChange={setShowSuspect} hideSearch/></div>
    </header>
    <div className="mover-toggles" role="group" aria-label="What to show">
      <button type="button" role="switch" aria-checked={hideMultiplied} onClick={()=>setHideMultiplied(on=>!on)} title="Funds built to move two or three times a stock in a day, or the opposite way"><i aria-hidden="true"/>Hide funds that multiply moves{multiplied>0&&<small>{multiplied}</small>}</button>
      <button type="button" role="switch" aria-checked={reasonOnly} onClick={()=>setReasonOnly(on=>!on)} title="Only moves with a news story or company filing we found"><i aria-hidden="true"/>Only with a known reason</button>
    </div>
    <MoverSides gainers={gainers} losers={losers} whyTags={whyTags} empty={reasonOnly?"No mover has a news story or filing we could find yet.":undefined} loading={state.loading} selected={symbol} onSelect={choose}/>
    </div>
    <div className="movers-notes">
      <WorthKnowingCard items={worthKnowing({movers:[...gainers,...losers],why:whyTags,strongDown,earnings,evidence:purposes.movers.evidence})} onSelect={choose}/>
      <MoverSessionContext context={result?.marketContext}/>
    </div>
    <section id="closer-look" className="d-col" aria-label="A closer look">
      <h2 className="d-h2">A closer look</h2>
      {symbol?<div className="stock-top"><MoverInstrument key={symbol} symbol={symbol} row={currentRow} windows={movesBySymbol.get(symbol)} rankingSource={result?.source} rankingAt={result?.lastUpdated}/></div>:<p className="d-block d-note" role="status">{state.loading?"Loading the top riser…":"Nothing to show yet."}</p>}
    </section>
    <section className="d-col" aria-label="The full list">
        <div className="d-between" style={{alignItems:"center"}}><h2 className="d-h2">The full list</h2>
          <div className="d-tabs" role="group" aria-label="Mover list view">
            {([["movers","Biggest moves"],["active","Most money traded"],["volume","Most shares traded"],["unusual","Busier than normal"]] as const).map(([value,label])=><button key={value} type="button" aria-pressed={listView===value} onClick={()=>setListView(value)} title={value==="movers"?"Provider ranking":"Sort the available mover candidates, not the entire market"}>{label}</button>)}
          </div></div>
        <div className="mover-table-search"><input className="control" type="search" aria-label="Filter ranked securities" placeholder="Filter by ticker or company" value={query} onChange={event=>setQuery(event.target.value)}/><select aria-label="Mover direction" className="control" value={side} onChange={event=>setDirection(event.target.value as typeof side)}><option value="both">Rising and falling</option><option value="up">Rising</option><option value="down">Falling</option></select></div>
        {listView!=="movers"&&<p className="muted text-xs">Sorted available mover candidates only; not a market-wide ranking.</p>}
        {hiddenSuspect.length>0&&<p className="mover-hidden-note" title={hiddenSuspect.map(row=>row.symbol+": "+likelyDataError(row)).join("\n")}>Hidden likely data errors: {hiddenSuspect.length} · <button type="button" className="mover-hidden-show" onClick={()=>setShowSuspect(true)}>Show</button></p>}
        {state.error && result?.status==="ok" && <p role="status" className="muted text-xs">Refresh failed. Showing the last retrieved ranking.</p>}
        {ready && extendedView && !isExtendedFresh && result?.status!=="ok" ? <section className="panel p-4" role="status"><p className="muted text-sm">{currentSession === "regular" || currentSession === "closed" ? "No extended-hours session open." : result?.reason ?? "Waiting for extended-hours observations."}</p><Link className="terminal-paper-trade mt-3" href="/market-analysis?mode=extended">Browse extended-hours listings</Link></section> : result?.status === "ok" ? <MoversTable whyTags={whyTags} spyChange={spyChange} title={moversTitle(hours,side)} rows={selected.map(row=>({...row,windowMoves:movesBySymbol.get(row.symbol)}))} feed={result.feed} windowAsOf={matchingWindows?.windowAsOf} windowFeed={matchingWindows?.windowFeed} selectedSymbol={symbol} onSelect={setSymbol}/> : <section className="panel p-4" role="status">{state.loading ? <LoadingSkeleton rows={6} label="Loading market movers"/> : <p className="font-semibold text-sm">Market movers unavailable</p>}{!state.loading&&<p className="muted mt-1 text-sm">{result?.reason??state.error}</p>}{!state.loading&&<button type="button" className="action mt-3" onClick={()=>void refresh()}>Try again</button>}</section>}
    </section>
  </div>;
}

const whyText=(tag:WhyTag|undefined,row:MarketMover)=>{
  const filing=row.facts?.risk?.recent?.[0],news=row.facts?.news?.status==="ok"?row.facts.news.links[0]:undefined;
  return news?.title??(filing?"New SEC filing: "+filing.label:tag?.kind==="news"?tag.detail.replace(/ \([^()]*UTC\).*$/,""):tag?.kind==="sec"?tag.detail:"No clear reason found");
};
/** A news story or company filing was found for this move. */
export const hasReason=(row:MarketMover,tag:WhyTag|undefined)=>Boolean(row.facts?.risk?.recent?.length)||row.facts?.news?.status==="ok"&&row.facts.news.links.length>0||tag?.kind==="news"||tag?.kind==="sec";
/** The five biggest falls and rises, side by side. Bar length follows the size of the move. */
export function MoverSides({gainers,losers,whyTags={},loading=false,hideWhy=false,empty="No moves to show right now.",selected,onSelect}:{hideWhy?:boolean;empty?:string;gainers:MarketMover[];losers:MarketMover[];whyTags?:Record<string,WhyTag>;loading?:boolean;selected?:string|null;onSelect:(symbol:string)=>void}){
  const {format}=useCurrency();
  const top=(rows:MarketMover[],up:boolean)=>rows.filter(row=>up?row.percentChange>0:row.percentChange<0).sort((a,b)=>Math.abs(b.percentChange)-Math.abs(a.percentChange)).slice(0,5);
  const sides=[["down","Falling",top(losers,false)],["up","Rising",top(gainers,true)]] as const;
  const max=Math.max(1,...sides.flatMap(([,,rows])=>rows.map(row=>Math.abs(row.percentChange))));
  if(!sides.some(([,,rows])=>rows.length))return <p className="d-block d-note" role="status">{loading?"Loading today’s moves…":empty}</p>;
  return <div className="mover-sides">{sides.map(([side,title,rows])=><section key={side} data-side={side} aria-label={title}><h2>{title}</h2>
    {rows.length?<ol>{rows.map(row=><li key={row.symbol}><div><button type="button" aria-pressed={selected===row.symbol} onClick={()=>onSelect(row.symbol)} title={row.symbol+", "+format(row.price)+". Show a closer look below"} style={{width:(30+Math.abs(row.percentChange)/max*50).toFixed(1)+"%"}}><span>{shortCompanyName(row.name)}</span><CompanyLogo symbol={row.symbol} size={42}/></button><strong>{(row.percentChange>0?"+":"−")+Math.abs(row.percentChange).toFixed(1)+"%"}</strong></div>{!hideWhy&&<p>{whyText(whyTags[row.symbol],row)}</p>}</li>)}</ol>:<p>Nothing here right now.</p>}
  </section>)}</div>;
}
