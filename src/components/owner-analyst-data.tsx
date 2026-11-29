"use client";
import {useState} from 'react';
import {recommendationCount,type Recommendation,type EarningsEstimate} from '../lib/studio/free-provider-data';
type Data={recommendations:{status:string;data:Recommendation[]};earnings:{status:string;data:EarningsEstimate[]}};
export function OwnerAnalystData({symbol}:{symbol:string}){
 const [result,setResult]=useState<{symbol:string;data:Data|null;loading:boolean}|null>(null);
 const active=result?.symbol===symbol?result:null;
 async function load(){
  setResult({symbol,data:null,loading:true});
  try{const response=await fetch('/api/account/research/provider-data?symbol='+encodeURIComponent(symbol),{cache:'no-store',signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error();const data:Data=await response.json();setResult({symbol,data,loading:false})}catch{setResult({symbol,data:null,loading:false})}
 }
 const rec=active?.data?.recommendations?.data??[],earn=active?.data?.earnings?.data??[],latest=rec[0];
 const labels=['Strong Buy','Buy','Hold','Sell','Strong Sell'];const colors=['#15803d','#4ade80','#eab308','#f87171','#b91c1c'];const counts=latest?[latest.strongBuy,latest.buy,latest.hold,latest.sell,latest.strongSell]:[];const total=latest?recommendationCount(latest):0;
 return <section className="space-y-3"><div className="flex flex-wrap justify-between items-center gap-2"><h3 className="font-semibold">Structured analyst data</h3><button className="control" type="button" disabled={active?.loading} onClick={()=>void load()}>{active?.loading?'Checking…':'Load analyst data'}</button></div>
 {active&&!active.loading&&!active.data&&<p className="muted text-sm">Owner access or provider data unavailable.</p>}
 {latest&&total>0?<><p className="muted text-sm">Finnhub · {latest.period} · {total} recommendations</p><div className="flex h-3 overflow-hidden rounded-full" aria-label="Rating distribution">{counts.map((n,i)=><div key={i} style={{width:(n/total*100)+'%',background:colors[i]}}/>)}</div><div className="grid grid-cols-2 sm:grid-cols-5 gap-2">{counts.map((n,i)=><div key={i}><small className="muted">{labels[i]}</small><p className="font-semibold" style={{color:colors[i]}}>{n}</p></div>)}</div><details><summary>Monthly recommendation history</summary><div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Period</th>{labels.map(l=><th key={l}>{l}</th>)}</tr></thead><tbody>{rec.map(r=><tr key={r.period}><td>{r.period}</td>{[r.strongBuy,r.buy,r.hold,r.sell,r.strongSell].map((n,i)=><td key={i}>{n}</td>)}</tr>)}</tbody></table></div></details></>:<p className="muted text-sm">Analyst consensus unavailable until a verified free provider returns coverage.</p>}
 {earn.length>0&&<details open><summary>Quarterly earnings estimates and actuals · Alpha Vantage</summary><div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Fiscal period</th><th>Estimated EPS</th><th>Reported EPS</th><th>Difference</th></tr></thead><tbody>{earn.map(r=><tr key={r.fiscalDate}><td>{r.fiscalDate}</td><td>{r.estimate??'Unavailable'}</td><td>{r.reported??'Unavailable'}</td><td>{r.estimate!==null&&r.reported!==null?(r.reported-r.estimate).toFixed(2):'Unavailable'}</td></tr>)}</tbody></table></div></details>}
 <p className="muted text-xs">Historical aggregate ratings are not individual analyst predictions. Accuracy requires dated individual forecasts and matched outcomes; no accuracy is inferred from consensus or news.</p></section>
}
