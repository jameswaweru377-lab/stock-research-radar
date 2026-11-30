"use client";

import { useRef, useState, type FormEvent } from 'react';
import type { HistoricalQuery, HistoricalResearchResult, HistoricalRow } from '../lib/market/alpaca-historical-research';
import { previousMarketSessionDate } from '../lib/studio/market-session';

type Selection=Omit<HistoricalQuery,'symbol'>;
type View={symbol:string;state:'idle'|'loading'|'disabled'|'error'}|{symbol:string;state:'result';result:HistoricalResearchResult};
const numeric=(n:number|null,digits=2)=>n===null?'Unavailable':n.toLocaleString('en-US',{maximumFractionDigits:digits});
const price=(n:number|null)=>n===null?'Unavailable':'$'+numeric(n,4);
function labels(kind:Selection['kind']){return kind==='bars'?['Open','High','Low','Close','Volume','VWAP','Trade count']:kind==='trades'?['Price','Shares','Exchange','Trade ID','Tape','Conditions']:['Bid','Ask','Bid shares','Ask shares','Spread','Bid exchange','Ask exchange'];}
function values(row:HistoricalRow){return row.kind==='bars'?[price(row.open),price(row.high),price(row.low),price(row.close),numeric(row.volume,0),price(row.vwap),numeric(row.tradeCount,0)]:row.kind==='trades'?[price(row.price),numeric(row.size,4),row.exchange??'Unavailable',row.tradeId??'Unavailable',row.tape??'Unavailable',row.conditions?.join(', ')??'Unavailable']:[price(row.bid),price(row.ask),numeric(row.bidSize,0),numeric(row.askSize,0),price(row.spread),row.bidExchange??'Unavailable',row.askExchange??'Unavailable'];}
export function AlpacaHistoricalResearch({symbol}:{symbol:string}){
 const [selection,setSelection]=useState<Selection>({kind:'bars',session:'regular',date:'',feed:'iex'});
 const [view,setView]=useState<View>({symbol,state:'idle'});
 const loading=useRef(false);
 const current=view.symbol===symbol?view:{symbol,state:'idle' as const};
 const currentResult=current.state==='result'?current.result:null;
 // Derive the default from the user's current NY date at the time of user interaction.
 const set=(patch:Partial<Selection>)=>{setSelection(v=>({...v,...patch}));setView({symbol,state:'idle'});};
 async function lookup(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(loading.current)return;loading.current=true;
  const date=selection.date||previousMarketSessionDate(new Date());
  if(!date){setView({symbol,state:'error'});loading.current=false;return;}
  const query={...selection,symbol,date};
  setView({symbol,state:'loading'});
  try{
   const response=await fetch('/api/account/research/alpaca-history?'+new URLSearchParams(query),{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(20000)});
   if(!response.ok){setView({symbol,state:'error'});return;}
   const data:HistoricalResearchResult=await response.json();
   if(data.symbol!==symbol||data.date!==date||data.kind!==query.kind||data.session!==query.session||data.feed!==query.feed){setView({symbol,state:'error'});return;}
   if(data.status==='disabled'){setView({symbol,state:'disabled'});return;}
   if(!['ok','partial','empty','unavailable'].includes(data.status)||!Array.isArray(data.rows)||data.rows.length>100||data.rows.some(r=>r.kind!==query.kind)){setView({symbol,state:'error'});return;}
   setView({symbol,state:'result',result:data});
  }catch{setView({symbol,state:'error'});}
  finally{loading.current=false;}
 }
 return <section className="panel space-y-3 p-4" aria-label="Private historical market activity">
  <div><p className="eyebrow">Optional private evidence</p><h2 className="text-lg font-semibold">Market session history</h2>
   <p className="muted text-sm">Inspect {symbol} during a selected US trading session in the past 30 days. One manual historical request, at most 100 observations. Completed intervals end at least 16 minutes ago. No live tape, streaming, overnight or automatic refresh.</p></div>
  <form className="space-y-3" onSubmit={lookup}>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="muted text-sm flex flex-col gap-1">Trading date (New York)<input className="control" type="date" value={selection.date} onChange={e=>set({date:e.target.value})} disabled={current.state==='loading'} /><span className="text-xs">Blank uses the previous trading date.</span></label>
    <label className="muted text-sm flex flex-col gap-1">Trading session<select className="control" value={selection.session} onChange={e=>set({session:e.target.value as Selection['session']})} disabled={current.state==='loading'}><option value="pre-market">Pre-market (04:00 to open ET)</option><option value="regular">Regular session</option><option value="after-hours">After-hours (close to 20:00 ET, 17:00 on early-close days)</option></select></label>
    <label className="muted text-sm flex flex-col gap-1">Evidence<select className="control" value={selection.kind} onChange={e=>set({kind:e.target.value as Selection['kind']})} disabled={current.state==='loading'}><option value="bars">Five-minute price / volume bars</option><option value="trades">Individual trade sample</option><option value="quotes">Individual bid / ask sample</option></select></label>
    <label className="muted text-sm flex flex-col gap-1">Feed<select className="control" value={selection.feed} onChange={e=>set({feed:e.target.value as Selection['feed']})} disabled={current.state==='loading'}><option value="iex">IEX (single exchange)</option><option value="sip">Historical SIP (all exchanges, ≥16 min old)</option></select></label>
   </div>
   <button className="control" type="submit" disabled={current.state==='loading'}>{current.state==='loading'?'Checking historical data…':'Check market session history'}</button>
  </form>
  {current.state==='disabled'&&<p className="muted text-sm" role="status">Unavailable: private historical research access is not enabled.</p>}
  {current.state==='error'&&<p className="muted text-sm" role="status">Unavailable: owner access, screened symbol, trading date or provider response could not be verified. No automatic retry.</p>}
  {currentResult&&<div className="space-y-3">
   <p className="text-sm" role="status">{currentResult.reason}</p>
   <p className="muted text-xs">{currentResult.source} · {currentResult.feed==='iex'?'IEX single exchange':'Historical consolidated SIP'} · raw USD · {currentResult.date} ({currentResult.session}) · Retrieved {currentResult.retrievedAt??'Unavailable'}.</p>
   {currentResult.window&&<p className="muted text-xs">Query window UTC: {currentResult.window.start} to {currentResult.window.endExclusive} (exclusive). {currentResult.window.completeSession?'Session window completed.':'Session window still partial.'} {currentResult.hasMore?'One page only; more observations exist.':''}</p>}
   {currentResult.rows.length>0&&<div className="overflow-x-auto" role="region" tabIndex={0} aria-label="Historical market observations">
    <table className="data-table"><caption className="sr-only">{symbol} historical {currentResult.kind} observations</caption><thead><tr><th scope="col">Observation (UTC)</th>{labels(currentResult.kind).map(l=><th key={l} scope="col">{l}</th>)}</tr></thead>
    <tbody>{currentResult.rows.map((row,i)=><tr key={row.asOf+':'+i}><th scope="row">{row.asOf}</th>{values(row).map((v,index)=><td key={index}>{v}</td>)}</tr>)}</tbody></table>
   </div>}
  </div>}
  <p className="muted text-xs">IEX is not consolidated market coverage and can be sparse, especially outside the regular session. SIP is historical only and requires current free-account entitlement. Missing bars are not zero volume. Individual observations are bounded samples, not a complete tape or execution-price guarantee. Data does not alter the research score. <a href="https://docs.alpaca.markets/us/docs/market-data-faq" className="underline" target="_blank" rel="noreferrer">Provider policy</a></p>
 </section>;
}
