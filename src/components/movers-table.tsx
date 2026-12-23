"use client";
import {shortCompanyName} from "../lib/market/company-name";
import Link from "next/link";
import {type CSSProperties,useEffect,useMemo,useRef,useState} from "react";
import {factProvenance} from "../lib/facts/format";
import {jumpFadeNote,riskNotes,normalDollars,sizeWord,type RiskNote} from "../lib/facts/mover-risk";
import type {WhyTag} from "./use-why-scan";
import {likelyDataError} from "../lib/market/mover-data-check";
import {readableAsOf} from "./market-facts-strip";
import {useWatchlist,toggleWatchlist} from "../lib/use-watchlist";
import {useCurrency} from "./currency";
import {formatSessionChange} from "../lib/market/display-session-change";
import {CompanyLogo} from "./company-logo";
import raceStyles from "../app/market-analysis/markets.module.css";
import gainersStyles from "./top-gainers.module.css";
import stockTableStyles from "./cheap-stocks.module.css";
import {useMoveShapesReading} from "./use-move-shapes";
import {moverWindows,type MoverWindow} from "../lib/market/mover-windows";
import type {MarketMover} from "../lib/market/alpaca-movers";

const compact = (value: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
/** Company size: price × shares the company reported to the SEC (an estimate, not float-adjusted). */
export const marketCap=(row:MarketMover)=>row.facts?.sharesOutstanding?.status==="ok"&&row.facts.sharesOutstanding.value&&row.price>0?row.facts.sharesOutstanding.value*row.price:null;
const time = (value: string | null) => value ? new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Nairobi", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" }).format(new Date(value)) : "Unavailable";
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
export const rvol=(row:MarketMover)=>row.facts?.relativeVolume?.status==="ok"&&row.facts.relativeVolume.value!=null?row.facts.relativeVolume.value:null;
function WhyBox({tag}:{tag:WhyTag}){
  return <span className="why-box" data-kind={tag.kind} title={tag.detail}>{tag.label}</span>;
}
export function WhyCell({facts}:{facts?:MarketMover["facts"]}){return <>{whyCell({facts} as MarketMover)}</>;}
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
/** One risk note at a time, so rows keep their height. It changes every 20 seconds (a click moves on at once); the full sentence is the hover text and every note stays in the page for screen readers. */
export function RiskCell({notes,seed}:{notes:RiskNote[];seed:number}){
  const [tick,setTick]=useState(0);
  useEffect(()=>{
    if(notes.length<2||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const t=window.setInterval(()=>setTick(n=>n+1),20000);return()=>window.clearInterval(t);
  },[notes.length]);
  if(!notes.length)return null;
  const at=(tick+seed)%notes.length,n=notes[at],text=n.label+". "+n.detail;
  const inner=<><span className="risk-icon" data-level={riskLevel(n.kind)} aria-hidden="true">⚠</span><span className="risk-label">{n.label}</span>{notes.length>1&&<span className="risk-count">{at+1} of {notes.length}</span>}</>;
  return <>
    {n.url?<a className="risk-pill" href={n.url} target="_blank" rel="noopener noreferrer" title={text}>{inner}</a>
      :<button type="button" className="risk-pill" title={text} onClick={()=>setTick(t=>t+1)}>{inner}</button>}
    <span className="sr-only">{notes.map(x=>x.label+". "+x.detail).join(" ")}</span>
  </>;
}
/** The gainers list shows a fixed lead warning; all existing details and links remain available on demand. */
function GainerWarning({ notes }: { notes: RiskNote[] }) {
  const lead = notes.find(note => riskLevel(note.kind) === 3) ?? notes[0];
  if (!lead) return null;
  return <details className={gainersStyles.warnings}>
    <summary className="risk-pill" title={lead.label + ". " + lead.detail}>
      <span className="risk-icon" data-level={riskLevel(lead.kind)} aria-hidden="true">⚠</span>
      <span className="risk-label">{lead.label}</span>
      <span className={gainersStyles.disclosure} aria-hidden="true">⌄</span>
    </summary>
    <ul className={gainersStyles.warningList}>
      {notes.map(note => <li key={note.kind}>
        {note.url ? <a className="studio-link" href={note.url} target="_blank" rel="noopener noreferrer">{note.label}</a> : <strong>{note.label}</strong>}
        <span>{note.detail}</span>
      </li>)}
    </ul>
  </details>;
}
export function MoversTable({ title, rows, feed, windowAsOf, windowFeed, sessionContext, selectedSymbol, onSelect, spyChange, whyTags, compactGainers = false }: { compactGainers?: boolean; whyTags?: Record<string,WhyTag>; spyChange?: number | null; title: string; rows: MarketMover[]; feed: "IEX" | "SIP"; windowAsOf?: string; windowFeed?: string; sessionContext?: string; selectedSymbol?: string; onSelect?: (symbol:string)=>void }) {
  const { format, currency, rate } = useCurrency();
  const { shapes, waiting: shapesWaiting } = useMoveShapesReading();
  const savedSymbols=useWatchlist();
  const [watchlistMessage,setWatchlistMessage]=useState("");
  const shortMoney=(value:number)=>currency!=="KES"?"$"+compact(value):rate?"KSh "+compact(value*rate.rate):format(value);
  const visibleWindows = moverWindows.filter(([minutes]) => [1, 5, 15, 45].includes(minutes));
  // Filings and news are often not there yet: those two columns appear only once they have something to show.
  const showFacts=!!onSelect||rows.some(row=>row.facts);
  const [sort,setSort]=useState<{key:SortKey;dir:"asc"|"desc"}|null>(null);
  const sorted=useMemo(()=>sortMoverRows(rows,sort),[rows,sort]);
  const topMove=compactGainers?1:rows.reduce((max,row)=>Number.isFinite(row.percentChange)?Math.max(max,Math.abs(row.percentChange)):max,1);
  const sortButton=(key:SortKey,label:string)=>{
    const active=sort?.key===key;
    return <button type="button" className="movers-sort" aria-label={key==="move"&&label==="Move"?"Session change":undefined} onClick={()=>setSort(active&&sort!.dir==="desc"?{key,dir:"asc"}:active&&sort!.dir==="asc"?null:{key,dir:"desc"})}>
      {label}<span aria-hidden="true">{active?(sort!.dir==="desc"?" ↓":" ↑"):""}</span>
    </button>;
  };
  const header=(key:SortKey,label:string,extra="",title?:string)=><th scope="col" className={extra} title={title} aria-sort={sort?.key===key?(sort.dir==="asc"?"ascending":"descending"):"none"}>{sortButton(key,label)}</th>;
  return <section className={compactGainers ? "d-block" : "panel overflow-hidden"} aria-label={title}>
    <div className={compactGainers ? "d-between" : "flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-3 sm:px-4"}>
      <h2 className={compactGainers ? "d-h2" : "font-semibold text-sm"}>{title}</h2>
      {windowAsOf && <span className="muted text-xs">Windows · {windowFeed==="iex"?"Live":windowFeed==="boats"?"Delayed overnight":"15-min delayed"} · {readableAsOf(windowAsOf)}</span>}
    </div>
    {sessionContext&&<p className="muted text-xs" style={{padding:"0 12px"}}>{sessionContext}</p>}
    {shapesWaiting&&rows.length>0&&<p className="muted text-xs mover-shape-wait" role="status" style={{margin:0,padding:"6px 16px"}}>Steady / Choppy / Spike / Faded tags start about 45 minutes after the open: they need 30 minutes of trading and the data is 15 minutes delayed.</p>}
    {rows.length ? <div className={compactGainers ? `d-scroll ${stockTableStyles.scroll}` : "studio-scroll movers-scroll"} role="region" aria-label={title + " table"} tabIndex={0}>
      <table className={compactGainers ? `d-table ${stockTableStyles.table} ${gainersStyles.table}` : "data-table market-movers-table text-xs movers-race-table"}>
        <thead><tr>{compactGainers ? header("symbol","Company") : <th scope="col" aria-sort={sort?.key==="symbol"||sort?.key==="move"?(sort.dir==="asc"?"ascending":"descending"):"none"}><div className="mover-race-header">{sortButton("symbol","Company")}<span title="Session change from the ranking feed’s previous close">{sortButton("move","Session change")}</span></div></th>}
          {compactGainers ? visibleWindows.map(([minutes,label])=><th key={minutes} scope="col" className={gainersStyles.interval} title={"Change over the last "+label}>{label}</th>) :
            <th scope="col" className="mover-windows-heading" title="Change over the last 1, 5, 15 and 45 minutes. A full bar represents a move of 10% or more in either direction.">Last 1m · 5m · 15m · 45m</th>}
          {showFacts&&<><th scope="col" data-left={compactGainers||undefined} title="Related company filings or headlines; not proof of the cause">Why</th>{header("rvol","Vol. vs normal","","Today's volume compared with the usual volume by this time of day")}<th scope="col" data-left={compactGainers||undefined} title="Warnings from SEC filings and corporate actions. Notes, not advice.">Watch out</th></>}
          {onSelect&&<th scope="col"><span className="sr-only">Watchlist</span></th>}
          {compactGainers&&header("move","Move",stockTableStyles.pinned,"Session change from the ranking feed’s previous close")}</tr></thead>
        <tbody>{sorted.map((row, index) => {
          const move=Number.isFinite(row.percentChange)?row.percentChange:null;
          const observationAt=row.observationAt,cap=marketCap(row),rv=rvol(row);
          const changeTone=move===null||move===0?undefined:move>0?"positive":"negative";
          const hasWindows=!compactGainers||visibleWindows.some(([minutes])=>Number.isFinite(row.windowMoves?.[minutes]));
          return <tr key={row.symbol} data-selected={selectedSymbol===row.symbol||undefined} data-vs-market={move===null||spyChange==null||!Number.isFinite(spyChange)?undefined:(move-spyChange).toFixed(2)}>
          <th scope="row" className={compactGainers ? gainersStyles.identity : "mover-race-identity"} data-tone={compactGainers ? undefined : changeTone}>
            <FlashOnChange value={row.price}/>
            <div className="mover-row-identity"><span className={compactGainers ? gainersStyles.rank : raceStyles.rank+" mover-rank"} title={row.providerRank?"Provider overall rank "+row.providerRank:undefined}>{String(index+1).padStart(2,"0")}</span>
              <div className={compactGainers ? gainersStyles.company : raceStyles.lane+" "+raceStyles.moversLane} style={compactGainers ? undefined : {"--c":"hsl("+([...row.symbol].reduce((n,c)=>n+c.charCodeAt(0),0)*37%360)+" 75% 62%)","--x":move===null?0:Math.sqrt(Math.abs(move)/topMove)} as CSSProperties}>
                {!compactGainers&&move!==null&&move!==0&&<span className={raceStyles.trail} aria-hidden="true"/>}
                <Link href={`/stocks/${encodeURIComponent(row.symbol)}`} title={row.name} className={compactGainers ? gainersStyles.companyLink+" no-underline hover:underline" : raceStyles.runner+" no-underline hover:underline"}>
                  <CompanyLogo symbol={row.symbol} size={34}/>
                  <span className={compactGainers ? gainersStyles.companyText : raceStyles.tag}>
                    <span className={compactGainers ? gainersStyles.ticker : raceStyles.sym}>{row.symbol}</span>{!compactGainers&&<b className="mover-today">{formatSessionChange(move)}</b>}
                    <small className="muted" title={observationAt?time(observationAt):undefined}>{format(row.price)}{row.observationKind==="indicative-midpoint"?" · indicative":observationAt?" · "+rowTime(observationAt):""}{shapes[row.symbol]&&<span className="steady-score shape-box ml-1" data-kind={shapes[row.symbol].kind} title={shapes[row.symbol].note}>{shapes[row.symbol].label}</span>}</small>
                    <small className="muted mover-sub">{shortCompanyName(row.name)}{cap!==null&&" · "+shortMoney(cap)+" "+sizeWord(cap)}</small>
                  </span>
                </Link>
              </div>
              {onSelect&&<button className="mover-row-preview" type="button" aria-label={"Preview "+row.symbol+" chart"} title={"Preview "+row.symbol} onClick={()=>onSelect(row.symbol)}><svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 16V4m0 12h14M5 12l4-5 3 3 5-6"/></svg></button>}</div>
          </th>
          {compactGainers ? (hasWindows ? visibleWindows.map(([minutes,label])=>{
            const raw=row.windowMoves?.[minutes];
            const value=typeof raw==="number"&&Number.isFinite(raw)?raw:null;
            const display=value===null?"—":formatSessionChange(value);
            return <td key={minutes} data-mover-interval={label} className={gainersStyles.interval} data-tone={value===null||value===0?undefined:value>0?"positive":"negative"} title={"Last "+label+": "+(value===null?"not available":display)}>{display}</td>;
          }) : <td colSpan={visibleWindows.length} className={gainersStyles.missing}><span className="muted" aria-label="Intraday changes unavailable">—</span></td>) :
          <td className="mover-windows"><div className="mover-window-grid">{visibleWindows.map(([minutes,label])=>{
            const raw=row.windowMoves?.[minutes];
            const m=typeof raw==="number"&&Number.isFinite(raw)?raw:null;
            const value=m===null?"—":formatSessionChange(m);
            const fill=m===null?0:Math.min(100,Math.abs(m)*10);
            return <span key={minutes} className="mover-window-gauge tabular-nums" data-tone={m===null||m===0?undefined:m>0?"positive":"negative"} title={"Last "+label+": "+(m===null?"not available":value)}>
              <span className="mover-window-label">{label}</span>
              <span className="mover-window-track" aria-hidden="true"><i style={{width:fill+"%"}}/></span>
              <span className="mover-window-value">{value}</span>
            </span>;
          })}</div></td>}
          {showFacts&&<><td className="mover-why" data-left={compactGainers||undefined}>{whyCell(row,whyTags?.[row.symbol])}</td>
          <td className="whitespace-nowrap tabular-nums" title={(factProvenance(row.facts?.relativeVolume)||"")+(feed==="IEX"&&row.turnover!==null?" · IEX turnover "+shortMoney(row.turnover):"")} data-tone={rv!==null&&rv>=3?"positive":undefined}>{rv===null?"—":<span className="vol-cell"><span className="vol-bar" aria-hidden="true"><i style={{width:Math.min(100,rv/30*100)+"%"}}/></span><b>{rv.toFixed(rv<10?1:0)+"×"}</b></span>}</td>
          <td className="mover-risks" data-left={compactGainers||undefined}>{(()=>{const fade=jumpFadeNote(move,normalDollars(row),cap);const dataIssue=likelyDataError(row);const notes=[...(dataIssue?[{kind:"data" as const,label:"Check: likely data error",detail:"This move is probably not real: "+dataIssue+"."}]:[]),...(fade?[fade]:[]),...riskNotes(row.facts?.risk,row.facts?.sharesOutstanding?.status==="ok"?row.facts.sharesOutstanding.value:null,cap)];
            return notes.length?(compactGainers?<GainerWarning notes={notes}/>:<RiskCell notes={notes} seed={index}/>):row.facts?.risk?<span className="muted">No warnings found</span>:"—";})()}</td></>}
          {onSelect&&<td><button type="button" className="mover-table-star" aria-pressed={savedSymbols.includes(row.symbol)} aria-label={(savedSymbols.includes(row.symbol)?"Remove ":"Add ")+row.symbol+(savedSymbols.includes(row.symbol)?" from":" to")+" watchlist"} aria-haspopup="dialog" onClick={async()=>setWatchlistMessage((await toggleWatchlist(row.symbol))??"")}>{savedSymbols.includes(row.symbol)?"★":"☆"}</button></td>}
          {compactGainers&&<td className={stockTableStyles.pinned} data-tone={changeTone}><b className="mover-today">{formatSessionChange(move)}</b></td>}
        </tr>;})}</tbody>
      </table>
    </div> : <p className="muted p-4 text-sm">No movers match this view. <Link href="/market-analysis">Browse Markets</Link></p>}{watchlistMessage&&<p role="alert" className="muted p-2">{watchlistMessage}</p>}
  </section>;
}
