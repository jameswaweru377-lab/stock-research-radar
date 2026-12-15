"use client";
import Link from "next/link";
import {useEffect,useRef,useState,useSyncExternalStore} from "react";
import {CompanyLogo} from "./company-logo";
import {useCurrency} from "./currency";
import {useSessionQuoteReading} from "./use-session-quotes";
import {useDisplayQuotes} from "./use-display-quotes";
import {useSymbolResearch,symbolIdentity,symbolFacts,SymbolFacts,PerformanceChips,UpcomingEarnings} from "./symbol-research";
import {useCopilotReading} from "./copilot/trade-check";
import {RadarPriceChart} from "./radar-price-chart";
import {withLiveTick} from "../lib/market/live-tick";
import {formatFact} from "../lib/facts/format";
import {useMoveShapes} from "./use-move-shapes";
import {TradeHeader,KeyNumbers} from "./copilot/overview-copilot";
import {useWatchlist,toggleWatchlist} from "../lib/use-watchlist";
import {marketSessionState,marketSessionDate,marketSessionOpen,marketSessionTradingDate} from "../lib/studio/market-session";
import {easternInstant} from "../lib/copilot/events";
import {companyName} from "../lib/market/company-name";
import {formatSessionChange} from "../lib/market/display-session-change";
import {moverWindows,type MoverWindow} from "../lib/market/mover-windows";
import type {MarketMover} from "../lib/market/alpaca-movers";
import type {MarketContext} from "../lib/facts";
import type {ChartBar} from "../lib/market/chart-intervals";

const compact=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?"—":new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:2}).format(n);
const percent=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?"—":formatSessionChange(n);
const tone=(n:number|null|undefined)=>n==null||!Number.isFinite(n)||n===0?undefined:n>0?"positive":"negative";
const timestamp=(at:string|null|undefined)=>at&&Number.isFinite(Date.parse(at))?new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(at))+" EAT":"Time unavailable";
/** Same-session closed-minute change; no interpolated or cross-session values. */
export function previewWindowMoves(bars:readonly ChartBar[],asOf:string|null|undefined){
 const end=Date.parse(asOf??"");if(!Number.isFinite(end))return {};
 const latestStart=Math.floor(end/60000)*60000-60000,phase=marketSessionState(new Date(latestStart)),date=marketSessionTradingDate(new Date(latestStart));
 if(phase==="closed"||!date)return {};
 const valid=bars.filter(b=>Number.isFinite(Date.parse(b.timestamp))&&b.close>0&&Number.isFinite(b.close)&&Date.parse(b.timestamp)<=latestStart&&marketSessionState(new Date(b.timestamp))===phase&&marketSessionTradingDate(new Date(b.timestamp))===date).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
 const latest=valid.at(-1),out:Partial<Record<MoverWindow,number>>={};if(!latest||latestStart-Date.parse(latest.timestamp)>600000)return out;
 for(const [n] of moverWindows){const prior=valid.findLast(b=>Date.parse(b.timestamp)<=latestStart-n*60000);if(prior)out[n]=(latest.close/prior.close-1)*100;}
 return out;
}
/** One row of periods. Each says which bars to load and how many to show. */
const periods=[
 {key:"1D",interval:"1m",range:"1d",count:100},
 {key:"5m",interval:"5m",range:"1d",count:100},
 {key:"15m",interval:"15m",range:"1d",count:100},
 {key:"4h",interval:"4h",range:"recent",count:100},
 {key:"1M",interval:"1d",range:"recent",count:22},
 {key:"1Y",interval:"1d",range:"recent",count:252},
] as const;
const chartReading=(raw:unknown):raw is {status:"ok";bars:ChartBar[];source:string;delay?:string}=>!!raw&&typeof raw==="object"&&(raw as {status?:string}).status==="ok"&&Array.isArray((raw as {bars?:unknown}).bars)&&typeof (raw as {source?:unknown}).source==="string";
type CardTab="chart"|"overview"|"financials"|"events"|"news";
const cardTabs:[CardTab,string][]=[["chart","Chart"],["overview","Overview"],["financials","Financials"],["events","Events"],["news","News"]];
type CardNews={id:string;headline:string;url?:string;source?:string;publishedAt:string};
function MoverNews({symbol}:{symbol:string}){
 const [state,setState]=useState<{symbol:string;items:CardNews[]}|null>(null);
 useEffect(()=>{const c=new AbortController();void fetch("/api/market/symbol-news?symbol="+encodeURIComponent(symbol),{signal:c.signal,cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{if(d?.status==="ok"&&Array.isArray(d.items)&&!c.signal.aborted)setState({symbol,items:d.items});else if(!c.signal.aborted)setState({symbol,items:[]});}).catch(()=>{if(!c.signal.aborted)setState({symbol,items:[]});});return()=>c.abort();},[symbol]);
 if(state?.symbol!==symbol)return <p className="muted">Loading news…</p>;
 if(!state.items.length)return <p className="muted">No news found for {symbol}.</p>;
 return <ul className="mover-card-list">{state.items.slice(0,6).map(n=><li key={n.id}><small className="muted">{n.source?n.source+" · ":""}{new Date(n.publishedAt).toLocaleDateString("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short"})}</small>{n.url?<a href={n.url} target="_blank" rel="noreferrer">{n.headline}</a>:<span>{n.headline}</span>}</li>)}</ul>;
}
function MoverChart({symbol,panels,live}:{symbol:string;panels:Record<Exclude<CardTab,"chart">,React.ReactNode>;live?:{price:number;at:string}|null}){
 const [tab,setTab]=useState<CardTab>("chart");
 const [height,setHeight]=useState<number|null>(null);
 const body=useRef<HTMLDivElement>(null);
 const choose=(next:CardTab)=>{if(tab==="chart"&&next!=="chart"&&body.current)setHeight(body.current.offsetHeight);setTab(next);};
 const [periodKey,setPeriodKey]=useState<(typeof periods)[number]["key"]>("1D");
 const period=periods.find(p=>p.key===periodKey)??periods[0],interval=period.interval;
 const [reading,setReading]=useState<{key:string;bars:ChartBar[];source:string;delay?:string}|null>(null);
 const key=symbol+":"+periodKey;
 useEffect(()=>{
  const controller=new AbortController();let busy=false,last=0;
  async function read(){
   if(busy||document.hidden||controller.signal.aborted||(last!==0&&marketSessionState(new Date())==="closed"))return;
   busy=true;last=Date.now();
   try{const r=await fetch("/api/market/chart?"+new URLSearchParams({symbol,interval,range:period.range,adjustment:"split"}),{signal:controller.signal,cache:"no-store"});const data:unknown=await r.json();
   if(!controller.signal.aborted&&r.ok&&chartReading(data))setReading({key,bars:data.bars,source:data.source,delay:data.delay});
   else if(!controller.signal.aborted)setReading(old=>old?.key===key?old:{key,bars:[],source:"Chart data unavailable"});}
   catch{if(!controller.signal.aborted)setReading(old=>old?.key===key?old:{key,bars:[],source:"Chart data unavailable"});}
   finally{busy=false;}
  }
  void read();const timer=window.setInterval(read,10_000);document.addEventListener("visibilitychange",read);
  return()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",read);};
 },[symbol,interval,key,period.range]);
 const current=reading?.key===key?reading:null;
 const stepMinutes=period.range==="1d"&&/^\d+m$/.test(interval)?Number.parseInt(interval,10):0;
 const shownBars=current&&stepMinutes&&live?withLiveTick(current.bars,live.price,live.at,stepMinutes):current?.bars??[];
 return <div className="mover-chart-panel">
  <nav className="mover-chart-tabs" aria-label="Selected company research">{cardTabs.map(([value,label])=><button key={value} type="button" aria-current={tab===value?"page":undefined} onClick={()=>choose(value)}>{label}</button>)}<Link href={"/chart/"+encodeURIComponent(symbol)} className="mover-full-chart">Full chart ↗</Link></nav>
  <div ref={body} hidden={tab!=="chart"}>
  <RadarPriceChart key={key} bars={shownBars} symbol={symbol} interval={interval} embedded compactStock viewConfig={{range:period.range,count:period.count}} minimal sourceStatus={current?.source} loading={!current} intervalControls={<div className="mover-chart-intervals" role="group" aria-label="Mover chart interval">{periods.map(p=>{const label=p.key;return <button key={p.key} type="button" aria-pressed={periodKey===p.key} onClick={()=>setPeriodKey(p.key)}>{label}</button>;})}</div>} footerStatus={<span>{current?.delay??current?.source??"Loading sourced chart"}</span>}/>
  </div>
  {tab!=="chart"&&<div className="mover-card-panel" style={height?{height}:undefined}>{panels[tab]}</div>}
 </div>;
}
export function MoverInstrument({symbol,row,windows,rankingSource,rankingAt}:{symbol:string;row?:MarketMover;windows?:Partial<Record<MoverWindow,number>>;rankingSource?:string;rankingAt?:string|null}){
 const {format}=useCurrency(),{quotes,snapshots}=useSessionQuoteReading([symbol,"SPY"],5_000);
 const close=useDisplayQuotes([symbol])[symbol],research=useSymbolResearch(symbol,true,close?.date),identity=symbolIdentity(symbol,research?.sec);
 const copilot=useCopilotReading(symbol,true),risk=copilot.reading;
 const shape=useMoveShapes()[symbol];
 const q=quotes[symbol],snap=snapshots[symbol],book=snap?.latestQuote;
 const saved=useWatchlist().includes(symbol),[message,setMessage]=useState("");
 const current=q?.status==="current"?q:null;
 const price=current?.price??row?.price??close?.price??q?.price??null;
 const change=current?(current.previousClose===null?null:current.price-current.previousClose):row?.change??close?.change??null;
 const move=current?current.changePercent:row?.percentChange??close?.changePercent??null;
 const spyMove=quotes.SPY?.changePercent,yValue=move!==null&&spyMove!=null&&Number.isFinite(spyMove)?move-spyMove:null;
 const source=current?snap?.source??current.feed:row?rankingSource:close?"Completed session":q?"Last observed quote":null;
 const at=current?.asOf??row?.observationAt??(row?rankingAt:null)??close?.date??q?.asOf;
 const name=row?.name&&row.name!==symbol?row.name:identity.name==="NVIDIA"&&symbol==="NVDA"?"NVIDIA Corporation":identity.name;
 const volume=current?snap?.dailyBar?.volume:row?.volume??close?.volume;
 const averageBars=(research?.bars??[]).slice(-30);
 const avg=averageBars.length===30&&averageBars.every(b=>Number.isFinite(b.volume)&&b.volume>=0)?averageBars.reduce((sum,b)=>sum+b.volume,0)/30:null;
 const relative=row?.facts?.relativeVolume?.status==="ok"?row.facts.relativeVolume.value:risk?.relativeVolume??null;
 const minuteEnd=risk?.minuteAsOf&&Number.isFinite(Date.parse(risk.minuteAsOf))?new Date(Date.parse(risk.minuteAsOf)+60000).toISOString():null;
 const fallbackWindows=previewWindowMoves(risk?.minuteBars??[],minuteEnd);
 const windowValues={...fallbackWindows,...windows};
 const shares=research?.sec?.ownership?.latest,sec=research?.sec;
 const shareAge=shares&&close?(Date.parse(close.date)-Date.parse(shares.asOf))/86400000:-1;
 const verifiedShares=shares&&close&&shares.shares>0&&shareAge>=0&&shareAge<=120&&shares.filed<=close.date&&sec?.identity?.entityType==="operating"&&sec.identity.listings.length===1?shares.shares:null;
 const cap=row?.facts?.sharesOutstanding?.status==="ok"&&row.facts.sharesOutstanding.value!=null&&price!==null?row.facts.sharesOutstanding.value*price:verifiedShares!==null&&close?verifiedShares*close.price:null;
 const size=cap===null?"—":cap<50e6?"Tiny":cap<300e6?"Micro":cap<2e9?"Small":cap<10e9?"Mid":"Large";
 const money=(v:number|null|undefined)=>v==null||!Number.isFinite(v)?"—":format(v);
 const activeBook=book?.status==="current"?book:null;
 const riskLabel=(v:boolean|null|undefined)=>v===true?"Active":v===false?"Not observed":"Unavailable";
 const facts=symbolFacts(sec,close),filings=(sec?.filings??[]).slice(0,5);
 const kv=(label:string,value:string)=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>;
 const panels={
  overview:<div className="mover-card-overview"><dl className="mover-card-facts">{[kv("Sector",identity.sector??"—"),kv("Industry",identity.industry??"—"),kv("Exchange",identity.exchange??"—"),kv("Size",size),kv("Volume",compact(volume)),kv("Avg volume (30D)",compact(avg)),kv("Vol vs normal",relative===null?"—":relative.toFixed(2)+"×")]}</dl>{research?.bars.length?<PerformanceChips bars={research.bars} source={research.source}/>:null}</div>,
  financials:facts.length?<SymbolFacts facts={facts}/>:<p className="muted">No SEC financial figures for {symbol}. Funds and some new listings have none.</p>,
  events:<div><UpcomingEarnings symbol={symbol}/>{filings.length?<ul className="mover-card-list">{filings.map(f=><li key={f.accession}><small className="muted">{f.filed}</small><a href={f.url} target="_blank" rel="noreferrer">{f.form}{f.description?" · "+f.description:""}</a></li>)}</ul>:<p className="muted">No recent SEC filings found.</p>}</div>,
  news:<MoverNews symbol={symbol}/>
 };
 return <>
 <section className="mover-instrument panel" aria-label="Selected company">
  <div className="mover-instrument-company"><CompanyLogo symbol={symbol} size={62}/><div><Link href={"/stocks/"+encodeURIComponent(symbol)} className="mover-company-name">{companyName(name)}</Link><div className="mover-company-meta"><span className="mover-ticker">{symbol}</span>{(row?.exchange||identity.exchange)&&<span>🇺🇸 {row?.exchange||identity.exchange}</span>}{identity.sector&&<span>{identity.sector}{identity.industry?" · "+identity.industry:""}</span>}</div></div><button type="button" className="mover-star" aria-pressed={saved} aria-label={(saved?"Remove ":"Add ")+symbol+(saved?" from":" to")+" watchlist"} onClick={async()=>setMessage(await toggleWatchlist(symbol))}>{saved?"★":"☆"}</button>{message&&<small role="alert">{message}</small>}</div>
  <div className="mover-instrument-price"><div><strong>{money(price)}</strong><span className="mover-price-change" data-tone={tone(move)}>{change===null?"":(change>0?"+":change<0?"−":"")+money(Math.abs(change))+" "}{percent(move)}</span></div><small>{timestamp(at)} · {source??"Price unavailable"}{current?.priceKind==="indicative-midpoint"?" · Indicative":""}</small>{shape&&<span className="steady-score shape-box mover-shape-tag" data-kind={shape.kind} title={shape.note}><small>{shape.label}</small></span>}</div>
  <dl className="mover-quote-stats"><div title={activeBook?.asOf??"Current quote unavailable"}><dt>Bid × Ask</dt><dd>{money(activeBook?.bid)} × {money(activeBook?.ask)}</dd></div><div><dt>Spread</dt><dd data-spread={activeBook?.spreadPercent!=null&&activeBook.spreadPercent>=2?"wide":undefined}>{money(activeBook?.spread)}{activeBook?.spreadPercent!=null?" ("+activeBook.spreadPercent.toFixed(2)+"%)":""}{activeBook?.spreadPercent!=null&&activeBook.spreadPercent>=2&&<small className="mover-wide-spread" title="The gap between the buy and sell price is large, so you would likely pay or lose a lot just to get in and out.">Wide spread</small>}</dd></div><div><dt>Volume</dt><dd>{compact(volume)}</dd></div><div title="Average of 30 completed daily bars, if available"><dt>Avg Vol (30D)</dt><dd>{compact(avg)}</dd></div></dl>
 </section>
 <section className="mover-metrics" aria-label="Selected company movement and risk">
  {moverWindows.filter(([n])=>![5,30,60].includes(n)).map(([n,label])=><div key={n} className="mover-metric" data-tone={tone(windowValues[n])} title={windows?.[n]!==undefined?"Mover ranking window":fallbackWindows[n]!==undefined?(risk?.minuteSource??"Closed minute observations")+" · "+timestamp(risk?.minuteAsOf):"Same-session minute data unavailable"}><span>{label}</span><strong>{percent(windowValues[n])}</strong></div>)}
  <div className="mover-metric mover-metric-center"><span>Vol vs Normal</span><strong>{relative===null?"—":relative.toFixed(2)+"×"}</strong></div><div className="mover-metric"><span>Size</span><strong>{size}</strong></div><div className="mover-metric" data-tone={yValue===null?undefined:tone(yValue)} title="Y = this stock's move today minus the S&P 500 (SPY) move, in percentage points"><span>Y (vs S&amp;P 500)</span><strong>{yValue===null?"—":(yValue>0?"+":"")+yValue.toFixed(1)+" pts"}</strong></div><div className="mover-metric mover-risk-metric" title="Only C and F are confirmed warnings; B is not used"><span>Risks ⓘ</span><small>B: Research only<br/>C: {riskLabel(risk?.flags.C)} · F: {riskLabel(risk?.flags.F)}</small></div>
 </section>
 <div className="mover-left-col"><div className="mover-chart-slot"><MoverChart symbol={symbol} panels={panels} live={current&&current.priceKind!=="indicative-midpoint"&&current.asOf?{price:current.price,at:current.asOf}:null}/></div>
  <section className="panel mover-trade-check" aria-label="Check this trade"><TradeHeader symbol={symbol} state={copilot}/>{risk?<KeyNumbers reading={risk} compact/>:<p className="muted p-3 text-sm">{copilot.pending?"Checking this trade…":copilot.error??"Trade check unavailable."}</p>}</section></div>
 </>;
}
const subscribe=(cb:()=>void)=>{const id=window.setInterval(cb,15_000);return()=>window.clearInterval(id);};
function MoverIndexStrip({context}:{context?:MarketContext}){
 const {quotes}=useSessionQuoteReading(["SPY","QQQ"],5_000);
 const rows=[["S&P 500 · SPY","SPY",context?.spy],["Nasdaq · QQQ","QQQ",context?.qqq]] as const;
 return <section aria-label="Market direction" className="terminal-market-reference">{rows.map(([label,sym,fact])=>{
  const live=quotes[sym]?.changePercent,value=live!==undefined&&Number.isFinite(live)?live:fact?.value??null;
  return <div key={sym}><p>{label}</p><strong data-tone={tone(value)}>{live!==undefined&&Number.isFinite(live)?percent(live):formatFact(fact)}</strong></div>;})}</section>;
}
export function MoverSessionContext({context}:{context?:MarketContext}){
 const minute=useSyncExternalStore(subscribe,()=>Math.floor(Date.now()/60000),()=>null);
 const now=minute===null?null:new Date(minute*60000),phase=now?marketSessionState(now):null,date=now?marketSessionDate(now):null;
 const open=date?Date.parse(easternInstant(date,"09:30")):null;
 const close=date?Date.parse(easternInstant(date,marketSessionOpen(new Date(easternInstant(date,"13:01")))?"16:00":"13:00")):null;
 const progress=phase==="regular"&&open!==null&&close!==null&&minute!==null?Math.max(0,Math.min(100,(minute*60000-open)/(close-open)*100)):null;
 const remaining=progress!==null&&close!==null&&minute!==null?Math.max(0,Math.ceil((close-minute*60000)/60000)):null;
 const clock=(t:number|null)=>t===null?"—":new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(t));
 return <section className="panel mover-session-context"><h2>Session &amp; Market Context</h2><div className="mover-session-tabs">{[["regular","Regular"],["pre-market","Pre-market"],["after-hours","After-hours"],["overnight","Overnight"]].map(([value,label])=><span key={value} data-active={phase===value}>{label}</span>)}</div>
 {progress!==null&&<div className="mover-session-progress" role="progressbar" aria-label="Regular session elapsed" aria-valuenow={Math.round(progress)}><i style={{width:progress+"%"}}/></div>}<div className="mover-session-status"><span data-tone={phase==="regular"?"positive":undefined}>● {phase==="regular"?"Regular Session (Open)":phase??"Checking session"}</span>{remaining!==null&&<small>{Math.floor(remaining/60)}h {remaining%60}m left</small>}</div>{phase==="regular"&&<p>{clock(open)} – {clock(close)} EAT</p>}<MoverIndexStrip context={context}/></section>;
}
export function MoverLeaderCard({title,rows,onSelect,onViewAll}:{title:string;rows:MarketMover[];onSelect:(symbol:string)=>void;onViewAll:()=>void}){
 const {format}=useCurrency();
 return <section className="panel mover-leader-card"><header><h2>{title}</h2><button type="button" onClick={onViewAll}>View All ›</button></header><table><thead><tr><th>#</th><th>Symbol</th><th>Price</th><th>Change</th><th>Volume</th></tr></thead><tbody>{rows.slice(0,5).map((row,i)=><tr key={row.symbol}><td>{i+1}</td><th scope="row"><button type="button" onClick={()=>onSelect(row.symbol)} title={"Preview "+companyName(row.name)}><CompanyLogo symbol={row.symbol} size={20}/>{row.symbol}</button></th><td>{format(row.price)}</td><td><span className="mover-price-change" data-tone={tone(row.percentChange)}>{percent(row.percentChange)}</span></td><td>{compact(row.volume)}</td></tr>)}</tbody></table>{!rows.length&&<p className="muted">No matching observations.</p>}</section>;
}
