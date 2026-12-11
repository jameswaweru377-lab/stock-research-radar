"use client";
import {useState} from 'react';
import type {ScorecardResult} from '../lib/studio/luna-scorecard';

const label={news:'News reviews',sec:'SEC filing reviews',shortlist:'Shortlist reviews'} as const;
const share=(n:number|null)=>n===null?'not enough data':n.toFixed(0)+'%';

export function LunaScorecardView({state}:{state:ScorecardResult|'idle'|'loading'}){
 if(state==='idle'||state==='loading')return null;
 if(state.status==='disabled')return <p className="muted">The scorecard needs Luna to be switched on.</p>;
 if(state.status!=='ready'||!state.scorecard)return <p className="muted">The scorecard could not be worked out just now.</p>;
 const s=state.scorecard;
 return <div className="space-y-2" data-testid="luna-scorecard">
  <p>Of {s.graded} reviewed stock events with {s.sessions} trading days since, <strong>{share(s.movedShare)}</strong> moved at least {s.thresholdPoints} points against the S&amp;P 500 (SPY). For the same stocks on ordinary weeks the figure is {share(s.baselineShare)}.</p>
  <p className="muted text-sm">A higher share than ordinary weeks means Luna is spending its reviews on events that matter. It does not check whether Luna&apos;s notes were right, and it is not a forecast. {s.pending} still waiting for {s.sessions} trading days; {s.noData} without price data.{state.history==='recent'?' Based on the latest 20 reviews only, because the review history function is not installed.':''}</p>
  {s.graded>0&&<ul className="text-sm">{(Object.keys(label) as (keyof typeof label)[]).filter(k=>s.byKind[k].graded).map(k=><li key={k}>{label[k]}: {s.byKind[k].moved} of {s.byKind[k].graded} moved</li>)}</ul>}
  {s.recent.length>0&&<table className="text-sm w-full"><thead><tr><th className="text-left">Event day</th><th className="text-left">Stock</th><th className="text-right">Vs SPY after {s.sessions} days</th></tr></thead>
   <tbody>{s.recent.map(r=><tr key={r.key+r.symbol}><td>{r.eventDate}</td><td>{r.symbol}</td><td className="text-right">{r.excess>0?'+':''}{r.excess.toFixed(1)} pts</td></tr>)}</tbody></table>}
 </div>;
}

/** Read-only: grades saved reviews against later prices. It never asks Luna for a new review. */
export function LunaScorecard(){
 const [state,setState]=useState<ScorecardResult|'idle'|'loading'>('idle');
 const load=()=>{
  setState('loading');
  fetch('/api/account/research/luna/scorecard',{cache:'no-store',credentials:'same-origin'})
   .then(async r=>setState(r.ok?await r.json() as ScorecardResult:{status:r.status===401||r.status===403?'disabled':'unavailable'}))
   .catch(()=>setState({status:'unavailable'}));
 };
 return <section aria-labelledby="luna-scorecard" className="space-y-2">
  <h3 id="luna-scorecard" className="font-semibold">Luna scorecard</h3>
  <p className="muted text-sm">Checks whether the events Luna reviewed went on to move the stock, using daily closes from Alpaca. Uses none of Luna&apos;s daily reviews.</p>
  <button type="button" className="control" onClick={load} disabled={state==='loading'}>{state==='loading'?'Checking…':'Check scorecard'}</button>
  <LunaScorecardView state={state}/>
 </section>;
}
