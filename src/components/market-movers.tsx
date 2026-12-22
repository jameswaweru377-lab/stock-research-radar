"use client";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {LoadingSkeleton} from "./loading-skeleton";
import {useReady} from "./use-ready";
import {useEffect,useState} from "react";
import {useSessionQuoteReading} from "./use-session-quotes";
import {useWhyScan} from "./use-why-scan";
import {isMultipliedFund} from "../lib/market/multiplied-fund";
import {likelyDataError} from "../lib/market/mover-data-check";
import {useWatchlist} from "../lib/use-watchlist";
import {moverSessionLabel} from "../lib/research-workflow";
import {marketSessionState} from "../lib/studio/market-session";
import type {MarketMover} from "../lib/market/alpaca-movers";
import {MoversControls} from "./movers-controls";
import {MoversTable,rvol} from "./movers-table";
import {MoverSides,hasReason} from "./mover-sides";
import {useMarketMoversReading} from "./use-market-movers-reading";

// Keep the original module API for Markets, Movers, and existing tests.
export {MoversControls} from "./movers-controls";
export {MoversTable,marketCap,sortMoverRows,WhyCell,RiskCell} from "./movers-table";
export {MoverSides,hasReason} from "./mover-sides";

export type MoverHours="today"|"extended"|"after-hours";
/** Which tab Movers opens on: After hours from 16:00 to 20:00 New York time, Outside hours overnight and before the open, else Today. */
export const openingHours=(phase:ReturnType<typeof marketSessionState>):MoverHours=>phase==="after-hours"?"after-hours":phase==="pre-market"||phase==="overnight"?"extended":"today";
const moversTitle=(hours:MoverHours,side:"up"|"down"|"both")=>{
  const where=hours==="after-hours"?"After hours":"Outside hours";
  if(side==="both")return hours==="today"?"Biggest moves (Today)":hours==="after-hours"?"After-hours movers":"Extended-hours movers";
  return (side==="up"?"Top gainers":"Top losers")+(hours==="today"?"":" ("+where+")");
};

/** strongDown and earnings come from the server page: the saved Strong but down list and report dates in the next week. */
/** `board` is the Who jumped and who fell block (hours, filters, bars) for Markets; `list` is the list only; `full` shares the header and list in one controller without duplicate bars. */
export function MarketMovers({part="list",strong=[]}:{part?:"board"|"list"|"full";strong?:string[]}={}) {
  const router=useRouter();
  const [pickedHours,setHours]=useState<MoverHours|null>(null);
  const [direction,setDirection]=useState<"up"|"down"|"both"|null>(null);
  const ready=useReady();
  const [clock,setClock]=useState(()=>Date.now());
  useEffect(()=>{const id=window.setInterval(()=>setClock(Date.now()),20_000);return()=>window.clearInterval(id);},[]);
  const phaseNow=marketSessionState(new Date(clock));
  // The page opens on whatever New York is doing now, and follows it until a tab is picked.
  const hours=pickedHours??(ready?openingHours(phaseNow):"today");
  const side=direction??(hours==="today"?"up":"both");
  const [query,setQuery]=useState("");
  const [listView,setListView]=useState<"movers"|"active"|"volume"|"unusual"|"strong">("movers");
  const [showSpecial,setShowSpecial]=useState(false);
  const [showSuspect,setShowSuspect]=useState(false);
  const hideMultiplied=true;
  const [reasonOnly,setReasonOnly]=useState(false);
  const afterHours=hours==="after-hours";
  const extendedView = hours === "extended";
  const {state,result,matchingWindows,refresh}=useMarketMoversReading(afterHours,extendedView,ready);
  const movesBySymbol = new Map([...(matchingWindows?.gainers??[]),...(matchingWindows?.losers??[])].map(row=>[row.symbol,row.windowMoves]));
  // Use the existing clock tick and the latest completed request rather than reading wall time during render.
  const observedAt=Math.max(clock,state.checkedAt);
  const resultAge=observedAt-Date.parse(result?.lastUpdated??"");
  const currentSession=marketSessionState(new Date(observedAt));
  const displayedSession=result?.status==="ok"?moverSessionLabel(result.session,result.sessionDate):null;
  const isExtendedFresh=(result?.session==="pre-market"||result?.session==="after-hours"||result?.session==="overnight")&&result.session===currentSession&&result.status==="ok"&&!state.error&&!!result.lastUpdated&&resultAge>=-5000&&resultAge<=20*60_000;
  const visibleSecurity=(row: MarketMover)=>showSpecial || (row.price>=1 &&
    !/\b(warrants?|rights?|units?)\b/i.test(row.name) &&
    (row.securityType==="common-stock" || !/[.\-](W|WS|R|RT|U)$/.test(row.symbol)));
  const suspect=(row:MarketMover)=>!showSuspect&&likelyDataError(row)!==null;
  const shown=(rows:MarketMover[])=>rows.filter(visibleSecurity);
  const hiddenSuspect=[...shown(result?.gainers??[]),...shown(result?.losers??[])].filter(suspect);
  const clean=(rows:MarketMover[]|undefined)=>shown(rows??[]).filter(row=>!suspect(row)),wanted=(row:MarketMover)=>!hideMultiplied||!isMultipliedFund(row.name);
  const allGainers=clean(result?.gainers),allLosers=clean(result?.losers);
  const checked=[...allGainers.filter(wanted).slice(0,25),...allLosers.filter(wanted).slice(0,25)].map(row=>row.symbol);
  const whyTags=useWhyScan(checked,useWatchlist());
  const keep=(row:MarketMover)=>wanted(row)&&(!reasonOnly||hasReason(row,whyTags[row.symbol]));
  const gainers=allGainers.filter(keep),losers=allLosers.filter(keep);
  const displayed = side==="both" ? [...gainers, ...losers].sort((a, b) => Math.abs(b.percentChange)-Math.abs(a.percentChange)) : side==="up" ? gainers : losers;
  const strongSet=new Set(strong);
  const candidates=listView==="movers"?displayed:listView==="strong"?losers.filter(row=>strongSet.has(row.symbol)&&row.percentChange<0):[...new Map([...gainers,...losers].map(row=>[row.symbol,row])).values()];
  const metric=(row:MarketMover)=>listView==="active"?row.turnover:listView==="volume"?row.volume:rvol(row);
  const ordered=listView==="movers"?candidates:listView==="strong"?[...candidates].sort((a,b)=>a.percentChange-b.percentChange):candidates.filter(row=>metric(row)!==null&&Number.isFinite(metric(row))).sort((a,b)=>metric(b)!-metric(a)!);
  const selected=ordered.filter(row=>(row.symbol+" "+row.name).toLowerCase().includes(query.trim().toLowerCase()));
  const spyLive=useSessionQuoteReading(["SPY"],5_000).quotes.SPY?.changePercent;
  const spyChange=spyLive!==undefined&&Number.isFinite(spyLive)?spyLive:result?.marketContext?.spy?.value??null;
  const choose=(next:string)=>router.push("/stocks/"+encodeURIComponent(next));
  return <div className="d-stack movers-page">
    {part!=="list"&&<div className="d-col" style={{gap:12}}>
    <header className="d-between" style={{alignItems:"center"}}>
      <div className="d-col" style={{gap:10}}><h2 className="d-h2">Who jumped and who fell</h2></div>
      <div className="d-row" style={{gap:8,alignItems:"center",flexWrap:"wrap"}}><div className="d-tabs" role="group" aria-label="Which hours">{([["today",result?.session==="last-completed"?"Last U.S. session":"Regular session"],["extended","Outside hours"],["after-hours","After hours"]] as const).map(([value,label])=><button key={value} type="button" aria-pressed={hours===value} onClick={()=>setHours(value)}>{label}</button>)}</div>
      <div className="mover-toggles" role="group" aria-label="What to show">
      <button type="button" role="switch" aria-checked={reasonOnly} onClick={()=>setReasonOnly(on=>!on)} title="Only moves with a news story or company filing we found"><i aria-hidden="true"/>Has a related story or filing</button>
    </div>
      <MoversControls query={query} showSpecial={showSpecial} onQueryChange={setQuery} onShowSpecialChange={setShowSpecial} showSuspect={showSuspect} onShowSuspectChange={setShowSuspect} hideSearch/></div>
    </header>
    {displayedSession&&<p className="d-note">{displayedSession}</p>}
    {part==="board"&&<MoverSides gainers={gainers} losers={losers} whyTags={whyTags} empty={reasonOnly?"No mover has a news story or filing we could find yet.":undefined} loading={state.loading} onSelect={choose}/>}
    </div>}
    {part!=="board"&&<section className="d-col" aria-label="The full list">
        <div className="d-between" style={{alignItems:"center"}}><h2 className="d-h2">The full list</h2>
          <div className="d-tabs" role="group" aria-label="Mover list view">
            {([["movers","Biggest moves"],["active","Most money traded"],["volume","Most shares traded"],["unusual","Busier than normal"],["strong","Strong but down today"]] as const).map(([value,label])=><button key={value} type="button" aria-pressed={listView===value} onClick={()=>setListView(value)} title={value==="movers"?"Provider ranking":"Sort the available mover candidates, not the entire market"}>{label}</button>)}
          </div></div>
        <div className="mover-table-search"><input className="control" type="search" aria-label="Filter ranked securities" placeholder="Filter by ticker or company" value={query} onChange={event=>setQuery(event.target.value)}/><select aria-label="Mover direction" className="control" value={side} onChange={event=>setDirection(event.target.value as typeof side)}><option value="both">Rising and falling</option><option value="up">Rising</option><option value="down">Falling</option></select></div>
        {listView==="strong"&&<p className="muted text-xs">{strong.length?"Big, profitable companies with growing sales that are falling today. Only those among the biggest fallers show here; the alert below catches the rest. Something to research, not a signal to buy.":"The list of strong companies is being prepared. It is built after each trading day."}</p>}
        {listView!=="movers"&&listView!=="strong"&&<p className="muted text-xs">Sorted available mover candidates only; not a market-wide ranking.</p>}
        {hiddenSuspect.length>0&&<p className="mover-hidden-note" title={hiddenSuspect.map(row=>row.symbol+": "+likelyDataError(row)).join("\n")}>Hidden likely data errors: {hiddenSuspect.length} · <button type="button" className="mover-hidden-show" onClick={()=>setShowSuspect(true)}>Show</button></p>}
        {state.error && result?.status==="ok" && <p role="status" className="muted text-xs">Refresh failed. Showing the last retrieved ranking.</p>}
        {state.loading ? <section className="d-block" aria-busy="true" aria-label={moversTitle(hours,side)} style={{minHeight:620}}><h2 className="d-h2">{moversTitle(hours,side)}</h2><div className="d-scroll" style={{marginBlock:12}}><LoadingSkeleton rows={10} label="Loading market movers"/></div></section> : ready && extendedView && !isExtendedFresh && result?.status!=="ok" ? <section className="panel p-4" role="status"><p className="muted text-sm">{currentSession === "regular" || currentSession === "closed" ? "No extended-hours session open." : result?.reason ?? "Waiting for extended-hours observations."}</p><Link className="terminal-paper-trade mt-3" href="/market-analysis?mode=extended">Browse extended-hours listings</Link></section> : result?.status === "ok" ? <MoversTable compactGainers={listView==="movers"&&side==="up"} whyTags={whyTags} spyChange={spyChange} title={moversTitle(hours,side)} rows={(query.trim()?selected:selected.slice(0,10)).map(row=>({...row,windowMoves:movesBySymbol.get(row.symbol)}))} feed={result.feed} sessionContext={displayedSession??undefined} windowAsOf={matchingWindows?.windowAsOf} windowFeed={matchingWindows?.windowFeed} onSelect={choose}/> : <section className="panel p-4" role="status"><p className="font-semibold text-sm">Market movers unavailable</p><p className="muted mt-1 text-sm">{result?.reason??state.error}</p><button type="button" className="action mt-3" onClick={()=>void refresh()}>Try again</button></section>}
    </section>}
  </div>;
}
