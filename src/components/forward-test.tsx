"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {PageCover} from "./page-cover";
import {CompanyLogo} from "./company-logo";
import type {ForwardReport,ForwardRow,PendingOrder} from "../lib/market/forward-test";
import type {SignalBook,SignalCell} from "../lib/market/forward-signals";
type Rule="hold"|"grok"|"gemini";
const RULES:[Rule,string,"shop"|"good"|"tech"][]=[["hold","Just holding","shop"],["grok","Grok trend","good"],["gemini","Gemini buy-the-dip","tech"]];
const usd=(n:number)=>"$"+Math.round(n).toLocaleString("en-US");
const signed=(n:number)=>(n>0?"+":n<0?"−":"")+usd(Math.abs(n));
const pct=(n:number)=>(n>0?"+":"")+n.toFixed(1)+"%";
const tone=(n:number)=>n>0?"d-up":n<0?"d-down":undefined;
export const day=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-KE",{day:"numeric",month:"short",year:"numeric"});
const stage=(days:number)=>days<60?"Too early to judge. A few weeks is mostly luck.":days<250?"Still early. Look for a pattern that holds for months, not a good week.":"More than a year of live days. This is starting to mean something.";
type Live={observations?:Record<string,string>;lastMarket?:string;asOf:string;date:string|null;delayMinutes:number;error:string|null};
type Orders={date:string;items:PendingOrder[]};
type State={kind:"loading"}|{kind:"signin";message:string}|{kind:"idle"}|{kind:"ok";report:ForwardReport;orders?:Orders;live?:Live;signals?:SignalBook}|{kind:"error";message:string};

function Curve({report}:{report:ForwardReport}){
 const {curve}=report,n=curve.dates.length;
 if(n<2)return <p className="d-note">The chart appears after the second trading day.</p>;
 const lines=RULES.map(([k,label])=>({k,label,v:curve[k].map(x=>(x/report.totals[k].start-1)*100)}));
 const all=lines.flatMap(l=>l.v),lo=Math.min(0,...all),hi=Math.max(0,...all),span=hi-lo||1;
 const x=(i:number)=>(i/(n-1))*600,y=(v:number)=>110-((v-lo)/span)*100;
 const color={hold:"var(--ink)",grok:"var(--green)",gemini:"var(--terracotta)"} as const;
 return <figure style={{margin:0}}><svg viewBox="0 0 600 120" role="img" aria-label="Portfolio result since the start, as a percentage, for holding, Grok and Gemini" style={{width:"100%",height:"auto"}}>
  <line x1="0" x2="600" y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity=".25" strokeDasharray="4 4"/>
  {lines.map(l=><polyline key={l.k} fill="none" stroke={color[l.k]} strokeWidth="2" points={l.v.map((v,i)=>x(i).toFixed(1)+","+y(v).toFixed(1)).join(" ")}/>)}
 </svg><figcaption className="d-note">{lines.map(l=><span key={l.k} style={{marginRight:16}}><b style={{color:color[l.k]}}>━</b> {l.label} {pct(l.v.at(-1)!)}</span>)}</figcaption></figure>;
}
const Cell=({row,rule}:{row:ForwardRow;rule:Rule})=>{const s=row[rule];return s?<td className={tone(s.returnPct)}>{pct(s.returnPct)}</td>:<td>—</td>;};
function StockName({row}:{row:ForwardRow}){return <Link className="d-name" href={"/stocks/"+encodeURIComponent(row.symbol)} prefetch={false}><CompanyLogo symbol={row.symbol} size={32}/><b>{row.symbol}</b></Link>;}

const clock=(iso:string)=>new Date(iso).toLocaleTimeString("en-KE",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit"});
const orderText=(o:PendingOrder)=>(o.side==="buy"?"Buy":"Sell")+(o.rule==="grok"?" "+o.slices+" of 3 parts":"");
/** What the market is doing right now and what the rules will do (or just did) at the open. */
export function LiveCard({orders,live}:{orders:Orders;live:Live}){
 const symbols=[...new Set(orders.items.map(o=>o.symbol))];
 return <div className="d-block" data-kind="tech" data-soft>
  <div className="d-row" style={{justifyContent:"space-between",alignItems:"baseline",flexWrap:"wrap"}}>
   <h2 className="d-h2">{live.error?"Stale report":live.date?"● Live now":"Waiting for the open"}</h2>
   <span className="d-note">{live.error?"Live prices unavailable ("+live.error+"). Showing saved daily results.":"Prices are "+live.delayMinutes+" minutes behind, updated "+clock(live.asOf)+" and every minute."}</span>
  </div>
  <p className="d-note">Last successful fetch {live.asOf||"unavailable"} · Last market observation {live.lastMarket??"unavailable"} · {orders.items.filter(o=>live.date===orders.date&&live.observations?.[o.symbol]).length} of {orders.items.length} orders with opening evidence. {orders.items.filter(o=>live.date!==orders.date||!live.observations?.[o.symbol]).length} pending.</p>
  <p className="d-note">{live.date?"Only stocks with a completed IEX opening minute have a model fill. Daily results exclude today.":"Opening evidence pending or missing for ("+day(orders.date)+")."}</p>
  {symbols.length===0?<p className="watch-empty">No eligible orders. Check coverage before interpreting an empty list.</p>:
   <div className="d-scroll" tabIndex={0} role="region" aria-label="Orders for the open"><table className="d-table"><thead><tr><th>Stock</th><th>Grok</th><th>Gemini</th><th>Status</th></tr></thead><tbody>
    {symbols.map(s=>{const g=orders.items.find(o=>o.symbol===s&&o.rule==="grok"),m=orders.items.find(o=>o.symbol===s&&o.rule==="gemini");return <tr key={s}><th scope="row"><Link className="d-name" href={"/stocks/"+encodeURIComponent(s)} prefetch={false}><CompanyLogo symbol={s} size={32}/><b>{s}</b></Link></th><td>{g?orderText(g):"—"}</td><td>{m?orderText(m):"—"}</td><td>{live.date===orders.date&&live.observations?.[s]?"Filled at the open (paper model)":"Waiting"}</td></tr>;})}
   </tbody></table></div>}
 </div>;
}
const sgn=(n:number)=>(n>=0?"+":"−")+Math.abs(n).toFixed(2)+"%";
export function SignalText({cell,asOpen}:{cell:SignalCell;asOpen:boolean}){
 const o=cell.open,c=cell.closed;
 return <>
  {o?<b className={o.returnPct>=0?"d-up":"d-down"}>{o.direction==="long"?"Bought":"Sold short"} {sgn(o.returnPct)}</b>
   :cell.waiting?<span>{asOpen?"Filling…":"Waiting: "}{cell.waiting==="long"?"buy":"sell short"}</span>:<span>—</span>}
  {c.trades>0&&<div className="d-note">{c.trades} done, {c.wins} won, {sgn(c.returnPct)}</div>}
 </>;
}
/** The four walk-forward signal strategies, trading by themselves on three steady and three volatile stocks. */
export function SignalCard({book,live}:{book:SignalBook;live:boolean}){
 return <div className="d-block" data-kind="money" data-soft>
  <h2 className="d-h2">Signal strategies</h2>
  <p className="d-note">Returns v2 use entry capital. Older short results used cover prices and require original inputs to verify. Paper v2 uses recorded volume and 15 bps per side. Confluence is unavailable on legacy windows missing volume. The Lab uses volume and defaults to 6 bps. Each trade is a $10,000 paper trade: signal at the close, bought at the next open, sold {book.horizon} days later. A short is a paper bet that the price falls. No real orders.</p>
  {book.groups.map(g=><div key={g.name} className="d-stack d-tight"><h3 className="d-h2">{g.name}</h3>
   <div className="d-scroll" tabIndex={0} role="region" aria-label={g.name}><table className="d-table"><thead><tr><th>Stock</th>{book.strategies.map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>
    {g.rows.map(r=><tr key={r.symbol}><th scope="row"><Link className="d-name" href={"/stocks/"+encodeURIComponent(r.symbol)} prefetch={false}><CompanyLogo symbol={r.symbol} size={32}/><b>{r.symbol}</b></Link></th>
     {book.strategies.map(s=><td key={s}><SignalText cell={r.cells[s]} asOpen={live}/></td>)}</tr>)}
   </tbody></table></div></div>)}
 </div>;
}
export function Overview({report}:{report:ForwardReport}){
 return <div className="d-stack d-tight">
  <div className="d-row pick-facts">{RULES.map(([k,label,kind])=>{const t=report.totals[k];if(t.value===null||t.returnPct===null)return <div key={k}>{label} unavailable</div>;return <div key={k} className="d-block" data-kind={kind} data-soft><b>{pct(t.returnPct)}</b><span>{label}: {usd(t.start)} became {usd(t.value)}</span>
   <span className="d-note" style={{display:"block"}}>{k==="hold"?t.profitable+" of "+report.tested+" stocks in profit":"Beat holding on "+t.beatHold+" of "+report.tested+" stocks, "+t.trades+" trades"}</span></div>;})}</div>
  <div className="d-block"><h2 className="d-h2">Whole portfolio since the start</h2><Curve report={report}/><p className="d-note">{stage(report.days)} Each of the {report.stocks} stocks started with {usd(report.capitalPerStock)} per rule.</p></div>
 </div>;
}
export function Sectors({report}:{report:ForwardReport}){
 return <div className="d-stack d-tight">{report.groups.map(g=>{
  const started=g.rows.filter(r=>r.hold),sum=(k:Rule)=>started.length===g.rows.length?(started.reduce((t,r)=>t+r[k]!.value,0)/(started.length*report.capitalPerStock)-1)*100:null;
  return <section key={g.name} className="d-block" data-kind={g.kind} data-soft aria-label={g.name}>
   <div className="d-row" style={{justifyContent:"space-between",alignItems:"baseline"}}><h2 className="d-h2">{g.name}</h2><span className="d-note">{started.length?RULES.map(([k,label])=>label.split(" ")[0]+" "+pct(sum(k)!)).join(" · "):"Starts on the next trading day"}</span></div>
   <div className="d-scroll" tabIndex={0} role="region" aria-label={g.name+" results"}><table className="d-table"><thead><tr><th>Stock</th><th>Holding</th><th>Grok</th><th>Gemini</th><th>Now in</th></tr></thead><tbody>
    {g.rows.map(r=><tr key={r.symbol}><th scope="row"><StockName row={r}/></th><Cell row={r} rule="hold"/><Cell row={r} rule="grok"/><Cell row={r} rule="gemini"/><td>{r.paused?<span title={r.paused}>⚠ Paused</span>:r.stale?<span title={r.stale}>⚠ No recent price</span>:r.grok?"Grok "+Math.round(r.grok.invested*100)+"% · Gemini "+Math.round(r.gemini!.invested*100)+"%":"—"}</td></tr>)}
   </tbody></table></div></section>;})}</div>;
}
export function OneStock({report}:{report:ForwardReport}){
 const rows=report.groups.flatMap(g=>g.rows),[symbol,setSymbol]=useState(rows[0].symbol),[rule,setRule]=useState<Exclude<Rule,"hold">>("grok");
 const row=rows.find(r=>r.symbol===symbol)!,s=row[rule],h=row.hold;
 return <div className="d-stack d-tight">
  <div className="d-row" style={{gap:12,flexWrap:"wrap"}}>
   <label className="d-field">Rule <select className="control" value={rule} onChange={e=>setRule(e.target.value as typeof rule)}><option value="grok">Grok trend</option><option value="gemini">Gemini buy-the-dip</option></select></label>
   <label className="d-field">Stock <select className="control" value={symbol} onChange={e=>setSymbol(e.target.value)}>{report.groups.map(g=><optgroup key={g.name} label={g.name}>{g.rows.map(r=><option key={r.symbol} value={r.symbol}>{r.symbol}</option>)}</optgroup>)}</select></label>
  </div>
  {!s||!h?<div className="d-block"><p className="watch-empty">{symbol} starts on the next trading day. Nothing to show yet.</p></div>:<>
   <div className="d-row pick-facts">
    <div className="d-block" data-kind={rule==="grok"?"good":"tech"} data-soft><b className={tone(s.returnPct)}>{signed(s.value-report.capitalPerStock)}</b><span>{rule==="grok"?"Grok":"Gemini"} profit on {symbol}, from {usd(report.capitalPerStock)} ({pct(s.returnPct)})</span></div>
    <div className="d-block" data-kind="shop" data-soft><b className={tone(h.returnPct)}>{pct(h.returnPct)}</b><span>just holding {symbol} ({usd(h.value)})</span></div>
    <div className="d-block" data-kind="rest" data-soft><b>{Math.round(s.invested*100)}%</b><span>invested right now · {s.trades} trades · worst fall {s.maxDrawdownPct.toFixed(1)}%</span></div>
   </div>
   {(row.paused||row.stale)&&<p className="d-note">⚠ {row.paused??row.stale}</p>}
   <div className="d-block"><h2 className="d-h2">Trades</h2>{s.log.length===0?<p className="watch-empty">No trade yet. The rule is waiting for its signal.</p>:
    <div className="d-scroll" tabIndex={0} role="region" aria-label="Simulated trades"><table className="d-table"><thead><tr><th>Day</th><th>What</th><th>Price</th></tr></thead><tbody>{[...s.log].reverse().map((t,i)=><tr key={i}><td>{day(t.date)}</td><td>{t.side==="buy"?"Paper buy":"Paper sell"}</td><td>${t.price.toFixed(2)}</td></tr>)}</tbody></table></div>}</div></>}
 </div>;
}

export function pollState(prev:State,next:State):State{
 if(prev.kind!=="ok"||!prev.live)return next;
 const error=next.kind==="error"?next.message:next.kind==="ok"?next.live?.error:null;
 if(error)return {...prev,signals:undefined,live:{...prev.live,date:null,observations:{},error}};
 return next;
}
async function fetchReport():Promise<State>{
 try{
  const response=await fetch("/api/market/forward-test?live=1",{credentials:"same-origin",signal:AbortSignal.timeout(45000)}),data=await response.json().catch(()=>({}));
  if(response.status===401)return {kind:"signin",message:data.reason??"Sign in as the research owner to see this."};
  if(!response.ok)throw new Error(typeof data.reason==="string"?data.reason:"The paper test could not be loaded.");
  return data.status==="ok"?{kind:"ok",report:data.report,orders:data.orders,live:data.live,signals:data.signals}:{kind:"idle"};
 }catch(e){return {kind:"error",message:e instanceof Error?e.message:"Unavailable."};}
}
export function ForwardTest(){
 const [state,setState]=useState<State>({kind:"loading"});
 const [tab,setTab]=useState<"all"|"sector"|"stock">("all");
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  let alive=true;
  const tick=()=>void fetchReport().then(next=>{if(alive)setState(prev=>pollState(prev,next));});
  tick();const timer=setInterval(tick,60_000);
  return()=>{alive=false;clearInterval(timer);};
 },[]);
 async function start(){
  setBusy(true);
  try{const response=await fetch("/api/market/forward-test",{method:"POST",credentials:"same-origin"});if(!response.ok)throw new Error((await response.json()).reason??"Could not start.");setState(await fetchReport());}
  catch(e){setState({kind:"error",message:e instanceof Error?e.message:"Could not start."});}
  setBusy(false);
 }
 const report=state.kind==="ok"?state.report:null;
 return <div className="d-stack d-tight">
  <PageCover kind="tech" shape="stair" title="Live paper test" lede="The Grok and Gemini rules trade 25 stocks on paper, one day at a time, from a fixed start. Fake money, real prices. Daily prices model hypothetical trades. Order execution is unverified."><Link className="d-btn" href="/strategy-lab" prefetch={false}>Strategy lab</Link><Link className="d-btn" href="/paper-results" prefetch={false}>My practice picks</Link></PageCover>
  {state.kind==="loading"&&<div className="d-block"><p className="watch-empty">Loading…</p></div>}
  {state.kind==="signin"&&<div className="d-block"><p className="watch-empty">{state.message}</p></div>}
  {state.kind==="error"&&<div className="d-block"><p role="status">{state.message}</p></div>}
  {state.kind==="idle"&&<div className="d-block"><h2 className="d-h2">Not started yet</h2><p>Starting saves today as day zero and gives every stock $10,000 per rule. After that it follows the market live and saves each finished day by itself.</p><button className="control" type="button" disabled={busy} onClick={()=>void start()}>{busy?"Starting…":"Start the paper test"}</button></div>}
  {report&&<>
   <p className="d-note">Started {day(report.startDate)} · last price day {day(report.lastDate)} · {report.days} trading day{report.days===1?"":"s"} so far{report.tested<report.stocks?" · "+(report.stocks-report.tested)+" stocks unavailable":""}.</p>
   <p>{report.legacy?"Legacy archive · coverage unverified. ":""}Daily bar-open model only. Historical fills have no independent execution evidence. $10,000 per rule and stock, 15 bps per side. Signal v2 requires recorded volume for confluence. Lab defaults to 6 bps.</p>
   <details><summary>Daily coverage · {report.unavailable} unavailable</summary>{report.coverage.map(c=><p key={c.date}>{c.date} · {c.observed}/{c.eligible} daily bars, {c.openings??"unknown"} verified opening minutes</p>)}</details>
   {report.stale.length>0&&<p className="d-note" role="status">⚠ Missing price, opening evidence or timely prior receipt for {report.stale.join(", ")}. Totals are unavailable. No orders for affected stocks.</p>}
   {state.kind==="ok"&&state.orders&&state.live&&<LiveCard orders={state.orders} live={state.live}/>}
   {state.kind==="ok"&&state.signals&&state.live&&<SignalCard book={state.signals} live={false}/>}
   <div className="d-tabs" role="group" aria-label="View">{([["all","All together"],["sector","By sector"],["stock","One stock"]] as const).map(([v,label])=><button key={v} type="button" aria-pressed={tab===v} onClick={()=>setTab(v)}>{label}</button>)}</div>
   {report.tested===0?<div className="d-block"><p className="watch-empty">Results require completed days, timely signals and matching opening evidence. See daily coverage above.</p></div>:tab==="all"?<Overview report={report}/>:tab==="sector"?<Sectors report={report}/>:<OneStock report={report}/>}
   <div className="d-block" data-soft><p className="d-note">How to read this: each stock gets $10,000 per rule and the rules are not changed after the start. A rule is only trusted if it beats just holding over months, in most stocks. Fills are modelled at the IEX bar open, not real trades or quotes. Prices are IEX daily bars, split-adjusted, with no dividends, 0.15% cost each way and no tax. The 25 stocks were picked for size and variety, but they are big companies today, so they lean toward winners. Simulated only. Nothing here is a real order, a forecast or advice.</p></div>
  </>}
 </div>;
}
