"use client";
import {companyName} from "../lib/market/company-name";
import Link from "next/link";
import {LoadingSkeleton} from "./loading-skeleton";
import {useEffect,useMemo,useState} from "react";
import {CompanyLogo} from "./company-logo";
import {useCurrency} from "./currency";
import {DismissibleDetails} from "./dismissible-details";
import {JUMP_SHARE_LIMIT,type MomentumLeader,type MomentumLeadersFile} from "../lib/market/momentum-leaders";
import {earningsLabel} from "../lib/market/earnings-estimate";

type SortKey="score"|"r12_1"|"r6"|"r3"|"r1"|"fromHigh"|"change1d"|"upMonths"|"dollarVolume"|"revenueGrowth";
/** Same colour rule as Markets and Movers: green above 0, red below 0, plain at 0 or unknown. */
const tone=(n:number|null|undefined)=>n==null||!Number.isFinite(n)||n===0?undefined:n>0?"positive":"negative";
const dayPct=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+Math.abs(n).toFixed(2)+"%";
const pct=(n:number|null|undefined,d=0)=>n==null||!Number.isFinite(n)?"—":(n>0?"+":"")+(n*100).toFixed(d)+"%";
const compact=(n:number)=>new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:1}).format(n);
const read=(r:MomentumLeader,k:SortKey)=>k==="revenueGrowth"?r.quality.revenueGrowth:k==="change1d"?(r.change1d==null?null:r.change1d/100):r[k] as number;

export function sortLeaders(rows:MomentumLeader[],key:SortKey,asc:boolean){
 return [...rows].sort((a,b)=>{const x=read(a,key),y=read(b,key);if(x==null)return y==null?0:1;if(y==null)return -1;return (asc?1:-1)*(x-y)||b.score-a.score;});
}

function Spark({values}:{values:number[]}){
 if(values.length<2)return null;const min=Math.min(...values),max=Math.max(...values),w=96,h=26,span=max-min||1;
 const d=values.map((v,i)=>(i?"L":"M")+(i*(w/(values.length-1))).toFixed(1)+" "+(h-2-(v-min)/span*(h-4)).toFixed(1)).join(" ");
 return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="One-year price path"><path d={d} fill="none" stroke="var(--positive,#22c55e)" strokeWidth="1.5"/></svg>;
}

function Profit({row}:{row:MomentumLeader}){
 const q=row.quality;
 if(q.profitable===null)return <span className="muted" title="SEC profit data not available for this company">—</span>;
 return <span data-tone={q.profitable?"positive":"negative"} title={q.netIncomeTtm!=null?(q.asOf&&/^CY\d{4}$/.test(q.asOf)?"Net income, year "+q.asOf.slice(2):"Net income, last 4 quarters")+": $"+compact(q.netIncomeTtm)+" (SEC filings)":undefined}>{q.profitable?"Profitable":"Loss"}</span>;
}

function Earnings({row}:{row:MomentumLeader}){
 const label=earningsLabel(row.earnings,new Date());
 const tip=row.earnings?.next?"Estimated from this company's past earnings releases ("+(row.earnings.basis??"SEC filings")+"; last "+row.earnings.last+"). Not an announced date. Prices can jump or drop sharply on earnings day.":"No earnings history found in SEC filings (often foreign companies).";
 return <span className="whitespace-nowrap" data-tone={label.soon?"negative":undefined} title={tip}>{label.soon&&"⚠ "}{label.text}</span>;
}

/** Market trend and industry mix: momentum tends to struggle when the whole market is falling. */
function Context({file}:{file:MomentumLeadersFile}){
 // Industry from the company's SEC filing (SIC description), else the listing's sector.
 const groups=new Map<string,number>();let known=0;for(const r of file.rows){const g=r.earnings?.industry??r.sector;if(g){known++;groups.set(g,(groups.get(g)??0)+1);}}
 const top=known>=file.rows.length*0.6?[...groups].sort((a,b)=>b[1]-a[1]).slice(0,3):[],m=file.market;
 return <div className="momentum-context text-xs">
  {m&&<p data-tone={m.above&&m.rising?"positive":!m.above?"negative":undefined} title={"S&P 500 (SPY) close "+m.close.toFixed(2)+" vs 200-day average "+m.sma200.toFixed(2)+" · "+m.asOf}>
   <strong>Market:</strong> {m.above?"S&P 500 above its 200-day average":"S&P 500 below its 200-day average"}{m.rising?" (average rising)":" (average falling)"}.{!m.above&&" Momentum stocks often struggle when the market is weak."}</p>}
  {top.length>0&&<p title="Industry from each company's SEC filing. Many leaders in one industry can fall together."><strong>Most leaders in:</strong> {top.map(([g,n])=>g+" "+n).join(" · ")} (of {file.rows.length})</p>}
 </div>;
}

/** Today's volume so far as a share of a normal full day (20-day average, consolidated volume). */
const volRatio=(r:MomentumLeader,volume:number|null|undefined)=>volume!=null&&r.avgVolume20?volume/r.avgVolume20:null;

export function MomentumLeaders({file}:{file:MomentumLeadersFile|null}){
 const {format}=useCurrency();
 const [tab,setTab]=useState<"leaders"|"today">("leaders");
 const [sort,setSort]=useState<{key:SortKey;asc:boolean}>({key:"score",asc:false});
 const [q,setQ]=useState(""),[profitOnly,setProfitOnly]=useState(false),[sector,setSector]=useState(""),[noJumps,setNoJumps]=useState(false);
 type Today={status:string;reason?:string;quotes:Record<string,{price:number;changePercent:number|null;asOf:string;feed:string|null;volume?:number|null}>};
 const [today,setToday]=useState<Today|null>(null),[upOnly,setUpOnly]=useState(true),[todaySort,setTodaySort]=useState<"gain"|"volume">("gain");
 useEffect(()=>{if(tab!=="today")return;const c=new AbortController();
  const pull=()=>{if(!document.hidden)fetch("/api/momentum/today",{cache:"no-store",signal:c.signal}).then(r=>r.json()).then((d:Today)=>setToday(d)).catch(()=>{});};
  const first=window.setTimeout(pull,0),t=window.setInterval(pull,60_000);
  return()=>{c.abort();clearTimeout(first);clearInterval(t);};},[tab]);
 const sectors=useMemo(()=>[...new Set((file?.rows??[]).map(r=>r.sector).filter((s):s is string=>!!s))].sort(),[file]);
 const rows=useMemo(()=>sortLeaders((file?.rows??[]).filter(r=>(!profitOnly||r.quality.profitable===true)&&(!noJumps||!((r.jumpShare??0)>JUMP_SHARE_LIMIT))&&(!sector||r.sector===sector)&&(r.symbol+" "+r.name).toLowerCase().includes(q.trim().toLowerCase())),sort.key,sort.asc),[file,profitOnly,sector,q,sort,noJumps]);
 const todayRows=useMemo(()=>(file?.rows??[]).map(r=>({r,q:today?.quotes[r.symbol]})).filter((x):x is {r:MomentumLeader;q:NonNullable<typeof x.q>}=>!!x.q&&x.q.changePercent!=null&&(!upOnly||x.q.changePercent>0)).sort((a,b)=>todaySort==="volume"?(volRatio(b.r,b.q.volume)??-1)-(volRatio(a.r,a.q.volume)??-1):(b.q.changePercent??0)-(a.q.changePercent??0)),[file,today,upOnly,todaySort]);
 const head=(key:SortKey,label:string,title?:string)=>{const active=sort.key===key;
  return <th scope="col" title={title} aria-sort={active?(sort.asc?"ascending":"descending"):"none"}><button type="button" className="movers-sort" onClick={()=>setSort(active?{key,asc:!sort.asc}:{key,asc:false})}>{label}{active?(sort.asc?" ↑":" ↓"):""}</button></th>;};
 const company=(symbol:string,name:string)=><th scope="row"><Link href={"/stocks/"+encodeURIComponent(symbol)} prefetch={false} className="flex items-center gap-2 no-underline hover:underline"><CompanyLogo symbol={symbol} size={21}/><span className="min-w-0"><span className="block font-semibold text-[var(--ink)]">{symbol}</span><span className="block max-w-[16rem] truncate text-[10px] font-normal muted">{companyName(name)}</span></span></Link></th>;
 return <section className="space-y-3">
  <div className="steady-head">
   <p className="muted text-xs">{file?<>Stocks rising steadily for months · {file.passed} of {file.universe.toLocaleString("en-US")} liquid stocks pass · close of {file.session}</>:"Preparing the first momentum list (built once per trading day)."}</p>
   {file&&<Context file={file}/>}
   <div className="terminal-compact-tabs" role="group" aria-label="Momentum view">
    <button type="button" aria-pressed={tab==="leaders"} onClick={()=>setTab("leaders")}>Momentum leaders</button>
    <button type="button" aria-pressed={tab==="today"} onClick={()=>setTab("today")}>Leaders today</button>
   </div>
  </div>
  {tab==="leaders"?<>
  <div className="terminal-movers-controls">
   <label className="terminal-movers-search"><span className="sr-only">Filter</span><input type="search" className="control terminal-theme-control" placeholder="Filter ticker or company" value={q} onChange={e=>setQ(e.target.value)}/></label>
   <DismissibleDetails className="terminal-movers-filter">
    <summary className="terminal-movers-filter-trigger" aria-label="Momentum filters"><span>Filter</span><span className="terminal-movers-filter-chevron" aria-hidden="true">⌄</span></summary>
    <div className="terminal-movers-filter-panel">
     <label className="terminal-movers-filter-option"><input type="checkbox" checked={profitOnly} onChange={e=>setProfitOnly(e.target.checked)}/><span><strong>Profitable only</strong><small>Positive net income over the last 4 quarters (SEC filings).</small></span></label>
     <label className="terminal-movers-filter-option"><input type="checkbox" checked={noJumps} onChange={e=>setNoJumps(e.target.checked)}/><span><strong>Hide one-day jumps</strong><small>Leaves out stocks where one single day made over 40% of the year&apos;s gain (usually news).</small></span></label>
     <label className="terminal-movers-filter-option"><span><strong>Sector</strong><select className="control" value={sector} onChange={e=>setSector(e.target.value)}><option value="">All sectors</option>{sectors.map(s=><option key={s}>{s}</option>)}</select></span></label>
    </div>
   </DismissibleDetails>
  </div>
  <section className="panel overflow-hidden" aria-label="Momentum leaders">
   {rows.length?<div className="studio-scroll" tabIndex={0} role="region" aria-label="Momentum leaders table"><table className="data-table steady-table text-xs">
    <thead><tr><th scope="col">Company</th><th scope="col">Price</th>{head("change1d","Last day")}{head("r1","1 month")}{head("r3","3 months")}{head("r6","6 months")}{head("r12_1","12 months","12-month return, skipping the latest month (the standard momentum measure)")}<th scope="col">1-year path</th>{head("fromHigh","From 52w high")}{head("upMonths","Up months","Months that ended higher, out of the last 12")}<th scope="col">Profit</th><th scope="col" title="Estimated next earnings date from past SEC earnings releases. ⚠ = within 7 days.">Earnings</th>{head("revenueGrowth","Revenue growth","Latest quarter vs the same quarter a year earlier (SEC)")}{head("score","Score","0–100 among leaders: risk-adjusted 12-month gain, 6-month gain, smoothness of the climb, closeness to the high")}</tr></thead>
    <tbody>{rows.map(r=><tr key={r.symbol}>
     {company(r.symbol,r.name)}
     <td className="tabular-nums whitespace-nowrap">{format(r.price)}</td>
     <td className="tabular-nums" data-tone={tone(r.change1d)}>{dayPct(r.change1d)}</td>
     <td className="tabular-nums" data-tone={tone(r.r1)}>{pct(r.r1)}</td>
     <td className="tabular-nums" data-tone={tone(r.r3)}>{pct(r.r3)}</td>
     <td className="tabular-nums" data-tone={tone(r.r6)}>{pct(r.r6)}</td>
     <td className="tabular-nums font-semibold whitespace-nowrap" data-tone={tone(r.r12_1)}>{pct(r.r12_1)}{(r.jumpShare??0)>JUMP_SHARE_LIMIT&&<span className="momentum-jump" title={"One day made "+Math.round((r.jumpShare??0)*100)+"% of this year's gain, usually a news jump rather than a steady climb."}> ⚡</span>}</td>
     <td><Spark values={r.sparkline}/></td>
     <td className="tabular-nums">{pct(r.fromHigh)}</td>
     <td className="tabular-nums">{r.upMonths}/12</td>
     <td><Profit row={r}/></td>
     <td><Earnings row={r}/></td>
     <td className="tabular-nums" data-tone={tone(r.quality.revenueGrowth)}>{pct(r.quality.revenueGrowth)}</td>
     <td><span className="steady-score" data-tone="positive"><span className="steady-bar"><i style={{width:r.score+"%"}}/></span><b>{r.score}</b></span></td>
    </tr>)}</tbody></table></div>
   :<p className="muted p-4 text-sm">{file?"No stock matches these filters.":"The list is built after each completed trading day. Check back after the next close."}</p>}
  </section></>
  :<><div className="terminal-movers-controls"><label className="terminal-movers-filter-option"><input type="checkbox" checked={upOnly} onChange={e=>setUpOnly(e.target.checked)}/><span><strong>Only leaders up today</strong></span></label>
   <div className="terminal-compact-tabs" role="group" aria-label="Sort leaders today"><button type="button" aria-pressed={todaySort==="gain"} onClick={()=>setTodaySort("gain")}>Biggest gain</button><button type="button" aria-pressed={todaySort==="volume"} onClick={()=>setTodaySort("volume")}>Heaviest trading</button></div></div>
  <section className="panel overflow-hidden" aria-label="Leaders today">
   {todayRows.length?<div className="studio-scroll" tabIndex={0} role="region" aria-label="Leaders today table"><table className="data-table steady-table text-xs">
    <thead><tr><th scope="col">Company</th><th scope="col">Price now</th><th scope="col">Today</th><th scope="col" title="Shares traded so far today compared with a normal full day (20-day average). All exchanges, 15 minutes delayed. Big moves on heavy trading are more meaningful than on light trading.">Volume so far</th><th scope="col">6 months</th><th scope="col">12 months</th><th scope="col">From 52w high</th><th scope="col">Earnings</th><th scope="col">Score</th></tr></thead>
    <tbody>{todayRows.map(({r,q})=><tr key={r.symbol}>
     {company(r.symbol,r.name)}
     <td className="tabular-nums">{format(q.price)}</td>
     <td className="tabular-nums font-semibold" data-tone={tone(q.changePercent)}>{dayPct(q.changePercent)}</td>
     <td className="tabular-nums whitespace-nowrap">{(()=>{const v=volRatio(r,q.volume);return v==null?"—":<span data-tone={v>=1?"positive":undefined} title={(q.volume??0).toLocaleString("en-US")+" shares vs normal "+Math.round(r.avgVolume20??0).toLocaleString("en-US")}>{v.toFixed(1)}× a normal day</span>;})()}</td>
     <td className="tabular-nums" data-tone={tone(r.r6)}>{pct(r.r6)}</td>
     <td className="tabular-nums" data-tone={tone(r.r12_1)}>{pct(r.r12_1)}</td>
     <td className="tabular-nums">{pct(r.fromHigh)}</td>
     <td><Earnings row={r}/></td>
     <td><span className="steady-score" data-tone="positive"><span className="steady-bar"><i style={{width:r.score+"%"}}/></span><b>{r.score}</b></span></td>
    </tr>)}</tbody></table></div>
   :!today?<LoadingSkeleton label="Loading live prices"/>:<p className="muted p-4 text-sm">{today.status==="ok"?"No momentum leader is up today yet.":today.reason??"Unavailable."}</p>}
  </section></>}
  <details className="muted text-xs"><summary>How this works</summary><p>Momentum leaders are stocks that have <b>risen steadily for months</b>: up at least 40% over 12 months (skipping the latest month; raised from 15% after a test), up over 6 months, price above its 50-day and 200-day averages with the 200-day still rising, within 20% of the 52-week high, no fall worse than 35% in the last 6 months, and at least 7 of the last 12 months ending higher. Price $5 or more and at least $10M traded a day. Companies the SEC filings show losing money over the last 4 quarters are left out. “Leaders today” shows the same leaders with today’s price (live in the regular session, refreshed every minute), biggest gain first. This ranks the past; it is not a prediction. <b>Tested on 2022–2025</b> (48 months, delisted stocks included where available): the top 20 by score beat the average eligible stock by about 1.3% a month (likely range 0.1% to 2.8%) and the S&amp;P 500 by about 0.6% a month, with a worst month of −16%. A second test (Dec 2025–Oct 2026 added) found a 40% minimum gave a better list than 15% in both periods. <b>Be aware:</b> from Dec 2025 to Oct 2026 the top 20 lost about 7% in total (−16% with the old 15% minimum) while the average stock rose: momentum can fall sharply when markets turn. <b>After realistic trading costs</b> (spread, price impact, broker and currency fees), following the top 20 did not beat simply holding the S&amp;P 500 in those months (about −13% vs +7%), so treat this list as a watchlist of strong stocks, not a buy list. ⚡ marks a stock where one day made over 40% of the year&apos;s gain. {file?.source}{file?.qualitySource?" · "+file.qualitySource:file?.qualityError?" · Profit data: SEC download failed ("+file.qualityError+"); retrying automatically.":" · Profit data: not set up yet."}{file&&" · List built "+new Date(file.generatedAt).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"})+" EAT."}</p></details>
 </section>;
}
