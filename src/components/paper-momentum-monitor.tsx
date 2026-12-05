"use client";
import {PATTERN_NAMES} from "../lib/market/classical-patterns";
import {classifyPatternAgreement} from "../lib/market/pattern-agreement";
import { useEffect, useState } from "react";
import { evaluatePaperSignal, PAPER_POLL_SECONDS, type PaperObservation, type PaperReading, type PaperAction } from "../lib/market/momentum-paper-engine";
import type { TopMoverPaperFeed } from "../lib/market/alpaca-paper-momentum.server";
import { marketSessionDate, marketSessionState } from "../lib/studio/market-session";

export type PaperHistoryEvent={symbol:string;action:PaperAction|"UNTRACKED"|"CAUTION"|"RECOVERY WATCH";reason:string;at:number};
type Model={feed:TopMoverPaperFeed|null;readings:Record<string,PaperReading>;now:number;history:PaperHistoryEvent[]};
const empty:Model={feed:null,readings:{},now:0,history:[]};
const actionTone=(action:PaperAction)=>action==="BUY"||action==="STRONG BUY"?"green":action==="SELL"||action==="STRONG SELL"?"red":action==="HOLD"?"blue":"amber";
// Presentation only: preserve engine actions and transition history unchanged.
export const paperPatternLabel=(action:string)=>({BUY:"BULLISH BIAS","STRONG BUY":"BULLISH BIAS",SELL:"BEARISH BIAS","STRONG SELL":"BEARISH BIAS",HOLD:"REFERENCE ACTIVE"} as Record<string,string>)[action]??action;
export const paperPatternReason=(reason:string)=>reason.replace(/\b(?:strong )?buy\b/gi,"bullish pattern").replace(/\b(?:strong )?sell\b/gi,"bearish pattern").replace(/\bshort\b(?!-term)/gi,"bearish").replace(/\bcover\b/gi,"reference closure");
const pct=(n:number|null)=>n===null||!Number.isFinite(n)?"N/A":(n>=0?"+":"")+n.toFixed(2)+"%";
const money=(n:number|null)=>n===null||!Number.isFinite(n)||n<=0?"N/A":"$"+n.toFixed(n<1?4:2);
const age=(stamp:string|null,now:number)=>stamp&&Number.isFinite(Date.parse(stamp))?Math.max(0,Math.floor((now-Date.parse(stamp))/1000))+"s":"N/A";
/** Bounded, in-memory transition log. Repeated polls never create duplicate events. */
export function recordPaperTransitions(history:PaperHistoryEvent[],previous:Record<string,PaperReading>,
  current:Record<string,PaperReading>,now:number,status:TopMoverPaperFeed["status"]):PaperHistoryEvent[]{
  const events:PaperHistoryEvent[]=[];
  for(const [symbol,reading] of Object.entries(current)){
    const prior=previous[symbol];
    if(reading.warning&&reading.warningAt!=null&&reading.warningAt!==prior?.warningAt){
      events.push({symbol,action:"CAUTION",reason:reading.warning,at:reading.warningAt});
    }
    if(reading.recoveryWatch&&reading.recoveryWatchAt!=null&&reading.recoveryWatchAt!==prior?.recoveryWatchAt){
      events.push({symbol,action:"RECOVERY WATCH",reason:reading.recoveryWatch,at:reading.recoveryWatchAt});
    }
    if(reading.action!==prior?.action&&(prior||reading.action!=="WAIT")){
      events.push({symbol,action:reading.action,reason:reading.reason,at:now});
    }
  }
  for(const [symbol,prior] of Object.entries(previous)){
    if(!current[symbol]&&(prior.action!=="WAIT"||prior.paperEntry||prior.warning||prior.recoveryWatch)){
      events.push({symbol,action:"UNTRACKED",at:now,reason:status==="ready"
        ?"Stock left the current top 25 ranking. Monitoring and its paper reference stopped."
        :"Market feed or session paused. This stock is no longer being monitored."});
    }
  }
  return [...events,...history].slice(0,30);
}
/** A closed market is a timed pause, not a permanent stop. A single visible-tab timer
 * is rearmed when the server's next-session response arrives. */
export function createPaperPollScheduler(load:()=>void,isVisible:()=>boolean){
  let timer:ReturnType<typeof setTimeout>|null=null,disposed=false;
  const cancel=()=>{if(timer!==null)clearTimeout(timer);timer=null;};
  const schedule=(status:TopMoverPaperFeed["status"],seconds:number)=>{
    cancel();
    if(disposed||!isVisible())return;
    const max=status==="closed"?7*24*60*60:60;
    const delay=Math.max(PAPER_POLL_SECONDS,Math.min(max,Number.isFinite(seconds)&&seconds>0?seconds:status==="closed"?300:30));
    timer=setTimeout(()=>{timer=null;if(!disposed&&isVisible())load();},delay*1000);
  };
  return {schedule,cancel,dispose:()=>{disposed=true;cancel();}};
}
/** Keep names and verified rank only, never stale price/signals or a different session.
 * A null incoming session also prevents retaining data after authorization failure. */
export function preserveUnavailableRanking(feed:TopMoverPaperFeed,previous:TopMoverPaperFeed|null):TopMoverPaperFeed{
  if((feed.status!=="unavailable"&&feed.status!=="closed")||feed.rows.length||!feed.sessionDate||
      !previous?.rankingAsOf||!previous.rows.length)return feed;
  if(feed.status==="unavailable"&&feed.sessionDate!==previous.sessionDate)return feed;
  const age=Date.parse(feed.checkedAt)-Date.parse(previous.rankingAsOf);
  if(!Number.isFinite(age)||age<0||age>7*24*60*60_000)return feed;
  const reason="Last verified ranking only; live inputs unavailable. "+(feed.reason??"Waiting for a fresh scan.");
  return {...feed,sessionDate:previous.sessionDate,rankingAsOf:previous.rankingAsOf,rankFeed:previous.rankFeed,coverage:previous.coverage,
    rows:previous.rows.map(row=>({...row,trade:null,quote:null,features:null,patternContext:null,reason}))};
}
function transitionFailure(now:number,reason:string,signedOut=false):TopMoverPaperFeed{
  return {status:"unavailable",feed:"IEX",mode:"sampled-rest",ruleVersion:"unavailable",checkedAt:new Date(now).toISOString(),
    sessionDate:signedOut?null:marketSessionDate(new Date(now)),marketState:marketSessionState(new Date(now)),rankingAsOf:null,rows:[],coverage:null,refreshAfterSeconds:30,reason};
}
function advance(feed:TopMoverPaperFeed|null,previous:Model,now:number):Model{
  if(feed)feed=preserveUnavailableRanking(feed,previous.feed);
  if(feed?.status==="closed")return {feed,readings:{},now,history:previous.history};
  const readings:Record<string,PaperReading>={};
  if(feed)for(const row of feed.rows){
    const observation=feed.status==="ready"?row:{...row,reason:row.reason??feed.reason??"IEX data unavailable."};
    readings[row.symbol]=evaluatePaperSignal(observation,previous.readings[row.symbol],now);
  }
  const newSession=Boolean(feed?.sessionDate&&previous.feed?.sessionDate&&feed.sessionDate!==previous.feed.sessionDate);
  const history=recordPaperTransitions(newSession?[]:previous.history,newSession?{}:previous.readings,readings,now,feed?.status??"unavailable");
  return {feed,readings,now,history};
}
function decode(payload:unknown):TopMoverPaperFeed|null{
  if(!payload||typeof payload!=="object")return null;
  const f=payload as TopMoverPaperFeed;
  if(!["ready","closed","unavailable"].includes(f.status)||f.feed!=="IEX"||f.mode!=="sampled-rest"||!["pre-market","regular","after-hours","overnight","closed"].includes(f.marketState)||!Array.isArray(f.rows)||f.rows.length>25||
      !f.rows.every(r=>typeof r.symbol==="string"&&typeof r.name==="string"&&typeof r.rank==="number"&&typeof r.dailyChangePct==="number")||
      typeof f.checkedAt!=="string"||!Number.isFinite(Date.parse(f.checkedAt))||typeof f.refreshAfterSeconds!=="number")return null;
  return f;
}
export function PaperMoverRows({rows,readings,now,paused=false,marketState="regular"}:{rows:PaperObservation[];readings:Record<string,PaperReading>;now:number;paused?:boolean;marketState?:"pre-market"|"regular"|"after-hours"|"overnight"|"closed"}){
  return <div className="divide-y divide-[var(--line)]">
    {rows.map(row=>{
      const reading=readings[row.symbol],action=paused?"PAUSED":reading?.action??"WAIT",tone=paused?"amber":actionTone(action as PaperAction);
      const pulse=reading&&now-reading.changedAt<1700&&action!=="WAIT"&&action!=="HOLD";
      const context=row.patternContext;
      const agreement=classifyPatternAgreement(context,now);
      const fresh=!paused&&context?.closedAt&&now-Date.parse(context.closedAt)<=120000&&now>=Date.parse(context.closedAt);
      const patterns=fresh&&context?context.patterns.filter(p=>now-Date.parse(p.closedAt)<=(p.minutes+2)*60000):[];
      return <article key={row.symbol} className="grid gap-2 px-3 py-3 sm:grid-cols-[minmax(95px,.75fr)_minmax(90px,.8fr)_minmax(105px,.8fr)_minmax(160px,2fr)] sm:items-center sm:px-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2"><span className="muted text-xs tabular-nums">#{row.rank}</span><a className="font-semibold hover:underline" href={"/chart/"+encodeURIComponent(row.symbol)}>{row.symbol}</a></div>
          <p className="muted mt-0.5 truncate text-[11px]" title={row.name}>{row.name}</p>
        </div>
        <div className="flex flex-wrap items-baseline gap-2 sm:block">
          <span className="font-semibold tabular-nums">{money(row.trade?.price??row.rankPrice??null)}</span>
          <span className="muted block text-[10px]">{row.trade?"IEX trade":row.rankPrice!=null?(paused?"Last ranking price":"Screener price"):"IEX trade unavailable"}</span>
          <span className="block text-xs font-medium tabular-nums text-emerald-500">{pct(row.dailyChangePct)} <span className="muted font-normal">{paused&&marketState==="overnight"?"Overnight ranking move":paused&&(marketState==="closed")?"Last session move":paused?"Extended-hours move":"Screener move"}</span></span>
          <span className="muted block text-[10px]">{row.trade?"Trade age "+age(row.trade.at,now):"No live trade"}</span>
        </div>
        <div className="flex items-center gap-2 sm:block">
          <div className={"inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold text-xs "+(tone==="green"?"bg-emerald-500/15 text-emerald-500":tone==="red"?"bg-rose-500/15 text-rose-500":tone==="blue"?"bg-sky-500/15 text-sky-500":"bg-amber-500/15 text-amber-500")+(pulse?" motion-safe:animate-pulse":"")}>
            <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-current"/>{paperPatternLabel(action)}
          </div>
          <p className="muted mt-1 text-[10px]">{paused?"Live paper signal paused":"Paper signal"}</p>
          {!paused&&reading?.dataUnavailable&&<span className="mt-1 inline-block rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-500">BLOCKED</span>}
          {!paused&&reading?.recoveryWatch&&<span className="mt-1 inline-block rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-500">RECOVERY WATCH</span>}
          {!paused&&reading?.warning&&<span className="mt-1 inline-block rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-500">CAUTION</span>}
        </div>
        <div className="min-w-0">
          <p className="text-xs leading-relaxed">{paused?(row.reason??"Market closed. This is a historical ranking, not a live signal."):paperPatternReason(reading?.reason??row.reason??"Waiting for the first observation.")}</p>
          {!paused&&reading?.recoveryWatch&&<p className="mt-1 text-xs text-sky-500">{paperPatternReason(reading.recoveryWatch)}</p>}
          {!paused&&reading?.warning&&<p className="mt-1 text-xs text-amber-500">{paperPatternReason(reading.warning)}</p>}
          {!paused&&<div className="muted mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] tabular-nums">
            <span>~10s move {pct(reading?.return10s==null?null:reading.return10s*100)}</span>
            <span>Spread {reading?.spreadBps==null?"N/A":reading.spreadBps.toFixed(0)+" bps"}</span>
            {row.features&&<span>Candle volume {row.features.volumeRatio.toFixed(2)}x recent bars</span>}
            {reading?.paperEntry&&<span>Paper invalidation {money(reading.paperEntry.invalidation)}</span>}
          </div>}
          {fresh&&context?<div className="mt-2 space-y-1 text-[11px]">
            <p className="muted">Closed candle research (not a paper entry)</p>
            <div className="flex flex-wrap gap-1">{patterns.length?patterns.map(p=><span key={p.id+":"+p.minutes} className={"rounded px-1.5 py-1 "+(p.direction==="bullish"?"bg-emerald-500/10 text-emerald-500":p.direction==="bearish"?"bg-rose-500/10 text-rose-500":"bg-amber-500/10 text-amber-500")}>{PATTERN_NAMES[p.id]} · {p.minutes}m · {p.direction}</span>):<span className="muted">No confirmed pattern on available closed bars</span>}</div>
            {agreement.direction==="conflict"?<p className="text-amber-500">Conflicting pattern evidence · research only</p>:agreement.patternCount>=2&&agreement.freshDirections.length>0&&(agreement.direction==="bullish"||agreement.direction==="bearish")?<p className={agreement.direction==="bullish"?"text-emerald-500":"text-rose-500"}>{agreement.direction==="bullish"?"Bullish pattern agreement":"Bearish pattern agreement"} · {agreement.patternCount} patterns{agreement.crossFamily?" · Cross-family":""}{agreement.crossTimeframe?" · Cross-timeframe":""}{!agreement.crossFamily&&!agreement.crossTimeframe?" · Same family and timeframe":""} · research only</p>:null}
            <p className="muted tabular-nums">Observed 5m {pct(context.horizons.return5m===null?null:context.horizons.return5m*100)} · 15m {pct(context.horizons.return15m===null?null:context.horizons.return15m*100)} · 60m {pct(context.horizons.return60m===null?null:context.horizons.return60m*100)}</p>
            <p className="muted">Contiguous candles: {context.frames.map(f=>f.minutes+"m "+f.closedBars).join(" · ")}</p>
          </div>:<p className="muted mt-1 text-[10px]">Closed pattern data unavailable or stale.</p>}
        </div>
      </article>;
    })}
  </div>;
}

export function PaperSignalHistory({history}:{history:PaperHistoryEvent[]}){
  return <details className="border-t border-[var(--line)] px-3 py-3 sm:px-4">
    <summary className="cursor-pointer text-xs font-semibold">Recent paper signal changes ({history.length})</summary>
    <p className="muted mt-2 text-[11px]">Historical changes only, not current signals. UTC timestamps. The last 30 changes from this page session are kept in memory, not saved after reload.</p>
    {history.length?<ul className="mt-2 max-h-60 divide-y divide-[var(--line)] overflow-y-auto">
      {history.map((event,i)=><li className="grid gap-1 py-2 text-xs sm:grid-cols-[100px_80px_100px_minmax(0,1fr)]" key={event.symbol+":"+event.at+":"+event.action+":"+i}>
        <time dateTime={new Date(event.at).toISOString()} className="muted tabular-nums">{new Date(event.at).toISOString().slice(11,19)} UTC</time>
        <span className="font-semibold">{event.symbol}</span>
        <span className={(event.action==="BUY"||event.action==="STRONG BUY"?"text-emerald-500":event.action==="SELL"||event.action==="STRONG SELL"?"text-rose-500":event.action==="CAUTION"?"text-amber-500":event.action==="RECOVERY WATCH"?"text-sky-500":"muted")+" font-semibold"}>{paperPatternLabel(event.action)}</span>
        <span className="muted">{paperPatternReason(event.reason)}</span>
      </li>)}
    </ul>:<p className="muted mt-2 text-xs">No paper signal changes recorded yet.</p>}
  </details>;
}
function MomentumCandles({bars}:{bars:NonNullable<PaperObservation["chartBars"]>}){
  if(!bars.length)return <div className="grid min-h-52 place-items-center muted text-sm">Verified candle history unavailable</div>;
  const low=Math.min(...bars.map(b=>b.low)),high=Math.max(...bars.map(b=>b.high)),span=Math.max(high-low,0.0001);
  const maxVolume=Math.max(1,...bars.map(b=>b.volume));
  const x=(i:number)=>12+(i+.5)*650/bars.length;
  const y=(value:number)=>10+(high-value)/span*175;
  const width=Math.max(2,Math.min(12,480/bars.length));
  return <svg viewBox="0 0 730 245" role="img" aria-label="Verified IEX closed candlesticks and volume" className="w-full">
    {[0,.25,.5,.75,1].map(f=><g key={f}><line x1="12" x2="664" y1={10+175*f} y2={10+175*f} stroke="var(--line)"/><text x="670" y={14+175*f} fontSize="10" fill="var(--sub)">{(high-span*f).toFixed(2)}</text></g>)}
    {bars.map((b,i)=>{const color=b.close>=b.open?"#22c55e":"#f05252";return <g key={b.timestamp}><line x1={x(i)} x2={x(i)} y1={y(b.high)} y2={y(b.low)} stroke={color}/><rect x={x(i)-width/2} y={Math.min(y(b.open),y(b.close))} width={width} height={Math.max(1,Math.abs(y(b.open)-y(b.close)))} fill={color}/><rect x={x(i)-width/2} y={228-35*b.volume/maxVolume} width={width} height={35*b.volume/maxVolume} fill={color} opacity=".5"/></g>})}
    {[0,Math.floor((bars.length-1)/2),bars.length-1].filter((i,j,a)=>a.indexOf(i)===j).map(i=><text key={i} x={x(i)} y="241" textAnchor="middle" fontSize="9" fill="var(--sub)">{new Date(bars[i].timestamp).toLocaleTimeString("en-KE",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hourCycle:"h23"})}</text>)}
  </svg>;
}
export function PaperMomentumMonitor({ onStoredFilter }: { onStoredFilter?: (filter: "breakout" | "reversal") => void } = {}){
  const [model,setModel]=useState<Model>(empty);
  const [refreshKey,setRefreshKey]=useState(0);
  const [selectedSymbol,setSelectedSymbol]=useState("");
  useEffect(()=>{
    let disposed=false,closed=false,inFlight=false;
    let controller:AbortController|null=null;
    const poller=createPaperPollScheduler(()=>void load(),()=>document.visibilityState==="visible");
    const load=async()=>{
      if(disposed||inFlight||document.visibilityState!=="visible")return;
      inFlight=true;controller=new AbortController();
      const requestController=controller;
      try{
        const response=await fetch("/api/momentum-radar/top-movers",{cache:"no-store",credentials:"same-origin",headers:{Accept:"application/json"},signal:requestController.signal});
        const payload:unknown=await response.json();
        if(disposed||requestController.signal.aborted)return;
        const feed=decode(payload);
        if(feed&&(response.ok||feed.status==="unavailable")){
          closed=feed.status==="closed";
          setModel(previous=>advance(feed,previous,Date.now()));
          poller.schedule(feed.status,feed.refreshAfterSeconds);
        }else{
          const now=Date.now();
          const reason=response.status===401?"Sign in to view the private paper monitor.":response.status===403?"Owner access is required or this private monitor request was blocked.":"Paper monitor data is temporarily unavailable.";
          const signedOut=response.status===401||response.status===403;
          closed=false;
          setModel(previous=>advance(transitionFailure(now,reason,signedOut),signedOut?empty:previous,now));
          poller.schedule("unavailable",30);
        }
      }catch{
        if(disposed||requestController.signal.aborted)return;
        const now=Date.now(),reason="Connection lost; no current paper signal.";
        closed=false;
        setModel(previous=>advance(transitionFailure(now,reason),previous,now));
        poller.schedule("unavailable",30);
      }finally{inFlight=false;controller=null;}
    };
    const visibility=()=>{
      if(document.visibilityState==="hidden"){
        poller.cancel();controller?.abort();
      }else{
        poller.cancel();
        // Re-evaluate staleness as soon as the page becomes visible before issuing the next request.
        setModel(previous=>advance(previous.feed,previous,Date.now()));
        // An aborted request settles shortly; schedule instead of overlapping.
        if(inFlight)poller.schedule("unavailable",PAPER_POLL_SECONDS);else void load();
      }
    };
    // This local clock never calls Alpaca by itself; it invalidates stale signals every second.
    const clock=setInterval(()=>{
      if(!disposed&&!closed&&document.visibilityState==="visible")setModel(previous=>advance(previous.feed,previous,Date.now()));
    },1000);
    document.addEventListener("visibilitychange",visibility);
    void load();
    return()=>{disposed=true;poller.dispose();clearInterval(clock);controller?.abort();document.removeEventListener("visibilitychange",visibility);};
  },[refreshKey]);
  const feed=model.feed;
  const selected=feed?.rows.find(row=>row.symbol===selectedSymbol)??feed?.rows[0];
  const selectedReading=selected?model.readings[selected.symbol]:undefined;
  const activeRows=feed?.status==="ready"?feed.rows:[];
  const [direction, setDirection] = useState<"all"|"long"|"short"|"patterns">("all");
  const rows = (feed?.rows ?? []).filter(row => {
    if (direction === "all") return true;
    if (feed?.status !== "ready") return false;
    if (direction === "patterns") return classifyPatternAgreement(row.patternContext, model.now).freshDirections.length > 0;
    const action = model.readings[row.symbol]?.action;
    return direction === "long" ? action === "BUY" || action === "STRONG BUY" : action === "SELL" || action === "STRONG SELL";
  });

  const label=!feed?"Connecting":feed.status==="closed"?(feed.marketState==="pre-market"?"Pre-market ranking":feed.marketState==="after-hours"?"After-hours ranking":feed.marketState==="overnight"?"Overnight ranking · signals paused":feed.rows.length?"Last session ranking":"Market closed"):feed.status==="unavailable"?(feed.rows.length?"Ranking available · signals paused":"Data unavailable"):feed.rows.length?"Paper monitoring":"Waiting for movers";
  return <section className="panel terminal-momentum overflow-hidden" id="live-signals" aria-labelledby="paper-momentum-title">
    <div className="terminal-tab-strip" role="group" aria-label="Signal views">
      <button type="button" onClick={() => setDirection("all")} aria-pressed={direction === "all"}>Pattern summaries</button>
      <button type="button" onClick={() => setDirection("long")} aria-pressed={direction === "long"}>Bullish bias</button>
      <button type="button" onClick={() => setDirection("short")} aria-pressed={direction === "short"}>Bearish bias</button>
      <button type="button" onClick={() => setDirection("patterns")} aria-pressed={direction === "patterns"}>Patterns</button>
      <a href="#stored-opportunities" onClick={() => onStoredFilter?.("breakout")}>Breakouts</a>
      <a href="#stored-opportunities" onClick={() => onStoredFilter?.("reversal")}>Reversals</a>
      <a href="#momentum-scan">Scan</a>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] p-3 sm:p-4">
      <div>
        <h2 id="paper-momentum-title" className="font-semibold">Top 25 market movers</h2>
        <p className="muted mt-1 text-xs">Unvalidated pattern summaries · SIP rankings · IEX chart data</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="badge" data-status={feed?.status==="ready"?"green":feed?.status==="closed"?"muted":"amber"}>{label}</span>
        <button type="button" className="rounded-lg border border-[var(--line)] px-3 py-2 text-xs font-medium" onClick={()=>setRefreshKey(n=>n+1)}>Refresh</button>
      </div>
    </div>
    <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-[var(--line)] px-3 py-2 text-[11px] sm:px-4">
      <span className="muted">Live quote sampling target: {PAPER_POLL_SECONDS}s while visible</span>
      <span className="muted">{feed && feed.status!=="ready" && feed.rows.length>0?"Last available rank":"Rank scan"}: {feed?.rankingAsOf?new Date(feed.rankingAsOf).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"N/A"}</span>
      <span className="muted">Ranking source: {feed?.rankFeed==="SIP"?"SIP screener":feed?.rankFeed==="IEX"?"IEX only":"Waiting"}</span>
      <span className="muted">Rules: {feed?.ruleVersion??"N/A"}</span>
    </div>
    {feed && feed.status!=="ready" && feed.rows.length>0&&<p role="status" className="border-b border-[var(--line)] bg-amber-500/5 px-3 py-2 text-xs text-amber-600">Ranked movers remain visible. Prices and percentage moves are historical or extended-session references. Live paper signals are paused.</p>}
    <div className="studio-scroll terminal-signal-table" tabIndex={0} role="region" aria-label="Scrollable live signals">
      <table className="data-table">
        <thead><tr>{["#", "Ticker", "Price", "Change %", "RSI (14)", "EMA 9 / 20", "Relative volume", "Pattern", "Signal", "Invalidation", "Updated"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{rows.map(row => {
          const reading = feed?.status === "ready" ? model.readings[row.symbol] : undefined;
          const patterns = classifyPatternAgreement(row.patternContext, model.now);
          return <tr key={row.symbol} data-selected={selected?.symbol === row.symbol && activeRows.length > 0}>
            <td>{row.rank}</td>
            <th scope="row"><button type="button" className="terminal-symbol-button" onClick={() => setSelectedSymbol(row.symbol)} aria-pressed={selected?.symbol === row.symbol && activeRows.length > 0} disabled={!activeRows.length}>{row.symbol}</button></th>
            <td>{money(row.trade?.price ?? row.rankPrice ?? null)}</td>
            <td data-tone={row.dailyChangePct > 0 ? "positive" : "negative"}>{pct(row.dailyChangePct)}</td>
            <td>{row.features?.rsi.toFixed(1) ?? "—"}</td>
            <td>{row.features ? money(row.features.ema9) + " / " + money(row.features.ema20) : "—"}</td>
            <td>{row.features ? row.features.volumeRatio.toFixed(2) + "×" : "—"}</td>
            <td>{patterns.freshDirections.length && row.patternContext ? row.patternContext.patterns.filter(pattern => {
              const minutesSinceClose = (model.now - Date.parse(pattern.closedAt)) / 60_000;
              return minutesSinceClose >= 0 && minutesSinceClose <= pattern.minutes + 2;
            }).map(pattern => PATTERN_NAMES[pattern.id]).join(", ") || "—" : "—"}</td>
            <td><span className="badge" data-status={reading?.dataUnavailable ? "amber" : actionTone(reading?.action ?? "WAIT")}>{reading?.dataUnavailable ? "BLOCKED" : paperPatternLabel(reading?.action ?? "—")}</span></td>
            <td>{money(reading?.paperEntry?.invalidation ?? null)}</td>
            <td>{age(row.trade?.at ?? null, model.now)}</td>
          </tr>;
        })}
        {rows.length === 0 && <tr><td colSpan={11} className="muted" role="status">{feed?.rows.length ? "No signals match this view." : feed?.reason ?? "Loading the current ranked gainers."}</td></tr>}
        </tbody>
      </table>
    </div>
    {activeRows.length>0&&selected&&<div className="terminal-signal-workbench grid gap-3 border-b border-[var(--line)] p-3 lg:grid-cols-[2fr_1fr]">
      <div className="min-w-0 rounded-lg border border-[var(--line)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><label className="text-xs font-semibold">Chart symbol <select className="control ml-2" value={selected.symbol} onChange={event=>setSelectedSymbol(event.target.value)}>{feed?.rows.map(row=><option key={row.symbol} value={row.symbol}>{row.symbol}</option>)}</select></label><strong className="tabular-nums">{money(selected.trade?.price??selected.rankPrice??null)} · {pct(selected.dailyChangePct)}</strong></div>
        <p className="muted my-2 text-xs">IEX completed 1-minute candles · current session · {selected.chartBars?.length??0} bars</p>
        <MomentumCandles bars={selected.chartBars??[]}/>
      </div>
      <div className="min-w-0 rounded-lg border border-[var(--line)] p-3"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Unvalidated pattern summary</h3><span className="badge" data-status={actionTone(selectedReading?.action??"WAIT")}>{paperPatternLabel(selectedReading?.action??"WAIT")}</span></div>
        <p className="muted mt-2 text-xs">{paperPatternReason(selectedReading?.reason??selected.reason??"Waiting for verified observations.")}</p>
        <dl className="mt-3 divide-y divide-[var(--line)]">{[
          ["RSI (14)",selected.features?.rsi.toFixed(1)??"Unavailable"],
          ["EMA 9 / 20",selected.features?money(selected.features.ema9)+" / "+money(selected.features.ema20):"Unavailable"],
          ["Relative candle volume",selected.features?selected.features.volumeRatio.toFixed(2)+"×":"Unavailable"],
          ["Paper invalidation",money(selectedReading?.paperEntry?.invalidation??null)],
          ["Risk / data status",selectedReading?.dataUnavailable?"Blocked":selectedReading?.warning?"Caution":"Not calibrated"]
        ].map(([key,value])=><div key={key} className="flex justify-between gap-2 py-2 text-xs"><dt className="muted">{key}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl>
        <a className="mt-3 inline-block text-xs underline" href={"/chart/"+encodeURIComponent(selected.symbol)}>Open full chart &amp; indicators</a><p className="mt-3 text-xs font-semibold">Detected patterns</p><p className="muted mt-1 text-xs">{(selectedReading?.dataUnavailable?undefined:selected.patternContext)?.patterns.map(pattern=>PATTERN_NAMES[pattern.id]+" · "+pattern.minutes+"m").join(", ")||"No confirmed pattern available"}</p>
      </div>
    </div>}
    {feed?.rows.length?<details className="terminal-research-details"><summary>Signal explanations &amp; source details</summary><PaperMoverRows rows={rows} readings={model.readings} now={model.now} paused={feed.status!=="ready"} marketState={feed.marketState}/></details>:<div className="p-6 text-center">
      <p className="text-sm font-medium">{feed?.reason??"Loading the current ranked gainers."}</p>
      <p className="muted mt-1 text-xs">{feed?.status==="closed"?"Automatic sampling will resume at the next regular session while this tab is visible.":"No sample prices or unverified pattern summaries are shown."}</p>
      <a href="/market-movers" className="mt-3 inline-block text-xs font-medium underline">View Market Movers rankings</a>
    </div>}
    <PaperSignalHistory history={model.history}/>
    <details className="border-t border-[var(--line)] px-3 py-2 text-xs sm:px-4">
      <summary className="cursor-pointer font-medium">V3 historical research evidence (small sample)</summary>
      <p className="muted mt-2">Eight preselected IEX windows, Nov 23–Dec 3, 2026; 6,548 evaluations per engine. Caution: 4/7 direction matches at 1m and 5m. Recovery watch: 1/2 at 1m, 0/2 at 5m; one missing outcome. Reversal alerts reduced from 7 to 5 total bearish transitions. No completed paper trades in final V3. Not live accuracy or proven profitability.</p>
    </details>
    <details className="border-t border-[var(--line)] px-3 py-3 text-xs sm:px-4">
      <summary className="cursor-pointer font-semibold">Independent reversal audit · 0 of 7 fresh events detected</summary>
      <p className="muted mt-2">Historical research, Dec 1–3, 2026. Eight new fixed IEX windows, tested against delayed consolidated SIP minute closes. Not a calibrated trading probability.</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded border border-[var(--line)] p-2"><p className="muted">Bearish detected</p><p className="mt-1 text-lg font-semibold tabular-nums text-amber-500">0 / 3</p><p className="muted">3 missed</p></div>
        <div className="rounded border border-[var(--line)] p-2"><p className="muted">Bullish detected</p><p className="mt-1 text-lg font-semibold tabular-nums text-amber-500">0 / 4</p><p className="muted">4 missed</p></div>
        <div className="rounded border border-[var(--line)] p-2"><p className="muted">Data / risk blocked</p><p className="mt-1 text-lg font-semibold tabular-nums">53.0%</p><p className="muted tabular-nums">5,348 / 10,088</p></div>
        <div className="rounded border border-[var(--line)] p-2"><p className="muted">Valid-data WAIT</p><p className="mt-1 text-lg font-semibold tabular-nums">38.5%</p><p className="muted tabular-nums">3,888 / 10,088</p></div>
      </div>
      <p className="mt-3">Combined warnings and actions: 3 non-matching alerts, 7 unscored near window boundaries, 0 duplicates. Bullish and bearish multi-pattern states: no fresh events emitted; accuracy N/A. No completed paper trades; one open simulated position, realized win rate N/A.</p>
      <p className="muted mt-2">Benchmark: strict seven-close peak or trough with at least 0.5% reversal over three minutes on each side. Matches from 60s before through 180s after pivot. Missing reference data is unknown, not a false alert. These are pattern matches, not all trading opportunities or actual returns.</p>
      <p className="muted mt-2">All 16 windows: 16,636 evaluations, 9,062 blocked (54.5%); 5,645 stale/missing trades, 1,694 insufficient closed candles, 1,447 low price/wide spread, 276 stale/missing quotes. Earlier eight windows: 0/2 reference events detected. Free IEX does not observe every consolidated-market trade. Live thresholds remain unchanged.</p>
    </details>
    <div className="border-t border-[var(--line)] bg-[var(--surface)] p-3 text-xs leading-relaxed muted">
      Labels are unvalidated research scenarios, not real orders or personalized trade instructions. REFERENCE ACTIVE refers to a simulated signal reference on this page, not your actual holdings. The ranking is consolidated SIP; live signal inputs use free single-venue IEX REST snapshots and candles, not consolidated trades. The ranking excludes warrants and unverified listings. CAUTION flags weakening momentum without a bearish pattern state; BLOCKED means required data or risk checks failed. RECOVERY WATCH is an unvalidated observation. Recovery and reversal rules are experimental, and repeated experimental episodes are suppressed for two minutes. Waiting for fresh quotes and closed candles may delay a signal. The top 25 verified common-stock gainers are monitored; stocks outside the provider&apos;s top 50 per side are not in this fast paper monitor. No automatic order is placed.
    </div>
  </section>;
}
