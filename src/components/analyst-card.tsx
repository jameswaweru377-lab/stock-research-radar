"use client";
import {useEffect,useState} from "react";
import {recommendationCount,type Recommendation,type EarningsEstimate} from "../lib/studio/free-provider-data";
import type {TargetBand,Accuracy} from "../lib/studio/sentisense-data";

type Data={recommendations:{status:string;data:Recommendation[]};earnings:{status:string;data:EarningsEstimate[]};priceTargets?:TargetBand|null};
type Named={name:string;slug:string;accuracy:Accuracy;calls:number};
const levels=[["Strong buy","strongBuy","#1f9d57"],["Buy","buy","#58c27d"],["Hold","hold","#e0b43a"],["Sell","sell","#ee8a6a"],["Strong sell","strongSell","#d2494f"]] as const;
const usd=(n:number)=>"$"+n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});

/** Analyst ratings, price targets and results against estimates. Provider figures only; nothing is filled in when a source is missing. */
export function AnalystCard({symbol,price}:{symbol:string;price:number|null}){
 const [state,setState]=useState<{symbol:string;data:Data|null}|"loading"|null>(null);
 const [named,setNamed]=useState<{symbol:string;loading:boolean;rows:Named[];failed:boolean}|null>(null);
 useEffect(()=>{
  const c=new AbortController();setState("loading");
  void fetch("/api/account/research/provider-data?symbol="+encodeURIComponent(symbol),{cache:"no-store",signal:c.signal}).then(r=>r.ok?r.json():null).then((d:Data|null)=>{if(!c.signal.aborted)setState({symbol,data:d});}).catch(()=>{if(!c.signal.aborted)setState({symbol,data:null});});
  return()=>c.abort();
 },[symbol]);
 async function loadNamed(){
  setNamed({symbol,loading:true,rows:[],failed:false});
  try{const r=await fetch("/api/account/research/analyst-accuracy?symbol="+encodeURIComponent(symbol),{cache:"no-store",signal:AbortSignal.timeout(65_000)});if(!r.ok)throw Error();const d=await r.json();setNamed({symbol,loading:false,rows:d.analysts??[],failed:false});}
  catch{setNamed({symbol,loading:false,rows:[],failed:true});}
 }
 if(state==="loading"||state===null)return <p className="muted" role="status">Checking analyst data…</p>;
 const data=state.symbol===symbol?state.data:null;
 if(!data)return <p className="muted">Analyst data is unavailable right now. It needs the owner sign-in and a connected provider.</p>;
 const rec=data.recommendations.data[0],total=rec?recommendationCount(rec):0,band=data.priceTargets??null,earn=data.earnings.data.slice(0,4);
 const positive=rec?rec.strongBuy+rec.buy:0,ref=price??band?.referencePrice??null;
 const lo=band?Math.min(band.low,ref??band.low):0,hi=band?Math.max(band.high,ref??band.high):0,at=(v:number)=>hi>lo?(v-lo)/(hi-lo)*100:50;
 const mine=named?.symbol===symbol?named:null;
 return <div className="analyst-card">
  <section aria-label="Analyst ratings">
   <h3>What analysts say</h3>
   {rec&&total>0?<><p className="analyst-lead"><b>{positive}</b> of {total} analysts rate it Buy or Strong buy</p>
    <div className="analyst-bar" role="img" aria-label={levels.map(([l,k])=>rec[k]+" "+l).join(", ")}>{levels.map(([l,k,c])=>rec[k]>0&&<i key={k} style={{flexGrow:rec[k],background:c}} title={l+": "+rec[k]}/>)}</div>
    <ul className="analyst-legend">{levels.map(([l,k,c])=><li key={k}><i style={{background:c}}/>{l} <b>{rec[k]}</b></li>)}</ul>
    <small className="muted">Finnhub, month of {rec.period}. Opinions, not advice.</small></>:<p className="muted">No analyst ratings found for {symbol}.</p>}
  </section>
  <section aria-label="Analyst price targets">
   <h3>Where they think it goes in 12 months</h3>
   {band?<><p className="analyst-lead">Average target <b>{usd(band.mean)}</b>{ref?<> · {band.mean>=ref?"+":"−"}{Math.abs((band.mean/ref-1)*100).toFixed(1)}% from {usd(ref)}</>:null}</p>
    <div className="analyst-range"><span style={{left:at(band.low)+"%",width:Math.max(0,at(band.high)-at(band.low))+"%"}}/>{ref&&<em style={{left:at(ref)+"%"}} title={"Price now "+usd(ref)}/>}<b style={{left:at(band.mean)+"%"}} title={"Average "+usd(band.mean)}/></div>
    <div className="analyst-range-labels"><span>Low <b>{usd(band.low)}</b></span><span>Average <b>{usd(band.mean)}</b></span><span>High <b>{usd(band.high)}</b></span></div>
    <small className="muted">SentiSense, {band.asOf.slice(0,10)}, {band.analysts} analysts. Targets are opinions and often miss.</small></>:<p className="muted">Price target coverage is unavailable for {symbol}.</p>}
  </section>
  {earn.length>0&&<section aria-label="Results against estimates"><h3>Results against estimates</h3>
   <ul className="analyst-quarters">{earn.map(q=>{const diff=q.estimate!==null&&q.reported!==null?q.reported-q.estimate:null;return <li key={q.fiscalDate}><small>{q.fiscalDate.slice(0,7)}</small><span>Expected <b>{q.estimate===null?"—":q.estimate.toFixed(2)}</b></span><span>Reported <b>{q.reported===null?"—":q.reported.toFixed(2)}</b></span><strong data-tone={diff===null?undefined:diff>=0?"up":"down"}>{diff===null?"—":diff>=0?"Beat":"Missed"}</strong></li>;})}</ul>
   <small className="muted">Earnings per share, Alpha Vantage.</small></section>}
  <section aria-label="Named analysts">
   <h3>Named analysts</h3>
   {!mine&&<><p className="muted">See who has called this stock before and how close they were. This takes up to a minute.</p><button type="button" className="d-btn" onClick={()=>void loadNamed()}>Show named analysts</button></>}
   {mine?.loading&&<p className="muted" role="status">Checking each analyst's past calls…</p>}
   {mine&&!mine.loading&&(mine.failed||!mine.rows.length?<p className="muted">No dated forecasts from named analysts were found for {symbol}.</p>:<ul className="analyst-people">{mine.rows.map(a=><li key={a.slug}><b>{a.name}</b><span>{a.calls} checked {a.calls===1?"call":"calls"}</span><strong>{a.accuracy.rate===null?"—":Math.round(a.accuracy.rate)+"% within 10%"}</strong></li>)}</ul>)}
   <small className="muted">Checked against real closing prices one year after each target. Free history is incomplete.</small>
  </section>
 </div>;
}
