"use client";
import {useEffect,useState} from "react";
import {ratingSplit,consensusLabel,type Recommendation,type EarningsEstimate} from "../lib/studio/free-provider-data";
import type {TargetBand,Accuracy} from "../lib/studio/sentisense-data";

type Data={recommendations:{status:string;data:Recommendation[];reason?:string};earnings:{status:string;data:EarningsEstimate[]};priceTargets?:TargetBand|null};
type Named={name:string;slug:string;accuracy:Accuracy;calls:number};
const split=[["Buy","buy","#1f9d57"],["Hold","hold","#e0b43a"],["Sell","sell","#d2494f"]] as const;
const month=(period:string)=>new Date(period+"T00:00:00Z").toLocaleDateString("en-US",{month:"long",year:"numeric",timeZone:"UTC"});
const shortMonth=(period:string)=>new Date(period+"T00:00:00Z").toLocaleDateString("en-US",{month:"short",year:"numeric",timeZone:"UTC"});
/** Plain reason when Finnhub gives nothing, so an empty card never hides a fault. */
function noRatings(symbol:string,reason?:string){
 if(reason==="none")return `Finnhub has no analyst ratings for ${symbol}.`;
 if(reason==="disabled")return "Analyst ratings are switched off. They need the Finnhub key on the site.";
 if(reason==="quota")return "Ratings couldn't load because the site's limit on Finnhub requests was reached. It tries again within 10 minutes.";
 if(reason==="format")return "Finnhub answered, but its reply couldn't be read. It tries again within 10 minutes.";
 if(reason==="provider")return "Finnhub didn't answer just now. It tries again within 10 minutes.";
 return `No analyst ratings found for ${symbol}.`;
}

/** Google Finance style summary: one ring with the leading view, then buy, hold and sell bars and the last three months. */
export function AnalystRating({symbol,months,reason}:{symbol:string;months:Recommendation[];reason?:string}){
 const rec=months[0],s=rec?ratingSplit(rec):null;
 if(!rec||!s||s.total===0)return <p className="muted">{noRatings(symbol,reason)}</p>;
 const label=consensusLabel(rec),pct=(n:number)=>n/s.total*100,buyEnd=pct(s.buy),holdEnd=buyEnd+pct(s.hold);
 const ring=`conic-gradient(${split[0][2]} 0 ${buyEnd}%, ${split[1][2]} ${buyEnd}% ${holdEnd}%, ${split[2][2]} ${holdEnd}% 100%)`;
 const trend=months.slice(0,3);
 return <>
  <div className="analyst-rating">
   <div className="analyst-ring" style={{background:ring}} role="img" aria-label={`${s.buy} buy, ${s.hold} hold, ${s.sell} sell`}><span><b>{label??"Mixed"}</b><small>{s.total} analysts</small></span></div>
   <div className="analyst-rating-body">
    <p className="analyst-rating-lead">Based on <b>{s.total}</b> analysts giving stock ratings to {symbol} in {month(rec.period)}</p>
    <ul className="analyst-split">{split.map(([l,k,c])=><li key={k}><span>{l}</span><i><em style={{width:pct(s[k])+"%",background:c}}/></i><b>{s[k]}</b></li>)}</ul>
   </div>
  </div>
  {trend.length>1&&<div className="analyst-trend" aria-label="Ratings in recent months">
   <h4>Last {trend.length} months</h4>
   <ul>{trend.map(m=>{const t=ratingSplit(m);return <li key={m.period}><small>{shortMonth(m.period)}</small><span className="analyst-mini" role="img" aria-label={`${t.buy} buy, ${t.hold} hold, ${t.sell} sell`}>{split.map(([l,k,c])=>t[k]>0&&<i key={k} style={{flexGrow:t[k],background:c}} title={l+": "+t[k]}/>)}</span><span>{t.buy} · {t.hold} · {t.sell}</span></li>})}</ul>
  </div>}
  <small className="muted">Finnhub monthly count of analysts with a current rating. Strong buy is counted as Buy and strong sell as Sell ({rec.strongBuy} strong buy, {rec.strongSell} strong sell). Opinions, not advice.</small>
 </>;
}
const usd=(n:number)=>"$"+n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});

/** Analyst ratings, price targets and results against estimates. Provider figures only; nothing is filled in when a source is missing. */
export function AnalystCard({symbol,price}:{symbol:string;price:number|null}){
 const [state,setState]=useState<{symbol:string;data:Data|null}|null>(null);
 const [named,setNamed]=useState<{symbol:string;loading:boolean;rows:Named[];failed:boolean;retrievedAt?:string|null}|null>(null);
 useEffect(()=>{
  const c=new AbortController();
  void fetch("/api/account/research/provider-data?symbol="+encodeURIComponent(symbol),{cache:"no-store",signal:c.signal}).then(r=>r.ok?r.json():null).then((d:Data|null)=>{if(!c.signal.aborted)setState({symbol,data:d});}).catch(()=>{if(!c.signal.aborted)setState({symbol,data:null});});
  return()=>c.abort();
 },[symbol]);
 async function loadNamed(){
  setNamed({symbol,loading:true,rows:[],failed:false});
  try{const r=await fetch("/api/account/research/analyst-accuracy?symbol="+encodeURIComponent(symbol),{cache:"no-store",signal:AbortSignal.timeout(65_000)});if(!r.ok)throw Error();const d=await r.json();setNamed({symbol,loading:false,rows:d.analysts??[],failed:false,retrievedAt:typeof d.retrievedAt==="string"?d.retrievedAt:null});}
  catch{setNamed({symbol,loading:false,rows:[],failed:true});}
 }
 if(state===null||state.symbol!==symbol)return <p className="muted" role="status">Checking analyst data…</p>;
 const data=state.data;
 if(!data)return <p className="muted">Analyst data is unavailable right now. It needs the owner sign-in and a connected provider.</p>;
 const band=data.priceTargets??null,earn=data.earnings.data.slice(0,4);
 const ref=price??band?.referencePrice??null;
 const lo=band?Math.min(band.low,ref??band.low):0,hi=band?Math.max(band.high,ref??band.high):0,at=(v:number)=>hi>lo?(v-lo)/(hi-lo)*100:50;
 const mine=named?.symbol===symbol?named:null;
 return <div className="analyst-card">
  <section aria-label="Analyst ratings">
   <h3>Analyst rating</h3>
   <AnalystRating symbol={symbol} months={data.recommendations.data} reason={data.recommendations.reason}/>
  </section>
  <section aria-label="Analyst price targets">
   <h3>Where they think it goes in 12 months</h3>
   {band?<><p className="analyst-lead">Average target <b>{usd(band.mean)}</b>{ref?<> · {band.mean>=ref?"+":"−"}{Math.abs((band.mean/ref-1)*100).toFixed(1)}% from {usd(ref)}</>:null}</p>
    <div className="analyst-range"><span style={{left:at(band.low)+"%",width:Math.max(0,at(band.high)-at(band.low))+"%"}}/>{ref&&<em style={{left:at(ref)+"%"}} title={"Price now "+usd(ref)}/>}<b style={{left:at(band.mean)+"%"}} title={"Average "+usd(band.mean)}/></div>
    <div className="analyst-range-labels"><span>Low <b>{usd(band.low)}</b></span><span>Average <b>{usd(band.mean)}</b></span><span>High <b>{usd(band.high)}</b></span></div>
    <small className="muted">SentiSense, {band.asOf.slice(0,10)}, {band.analysts} analysts{band.retrievedAt?`, fetched ${band.retrievedAt.slice(0,10)}`:""}. Targets are opinions and often miss.</small></>:<p className="muted">Price target coverage is unavailable for {symbol}.</p>}
  </section>
  {earn.length>0&&<section aria-label="Results against estimates"><h3>Results against estimates</h3>
   <ul className="analyst-quarters">{earn.map(q=>{const diff=q.estimate!==null&&q.reported!==null?q.reported-q.estimate:null;return <li key={q.fiscalDate}><small>{q.fiscalDate.slice(0,7)}</small><span>Expected <b>{q.estimate===null?"—":q.estimate.toFixed(2)}</b></span><span>Reported <b>{q.reported===null?"—":q.reported.toFixed(2)}</b></span><strong data-tone={diff===null?undefined:diff>=0?"up":"down"}>{diff===null?"—":diff>=0?"Beat":"Missed"}</strong></li>;})}</ul>
   <small className="muted">Earnings per share, Alpha Vantage.</small></section>}
  <section aria-label="Named analysts">
   <h3>Named analysts</h3>
   {!mine&&<><p className="muted">See who has called this stock before and how close they were. This takes up to a minute.</p><button type="button" className="d-btn" onClick={()=>void loadNamed()}>Show named analysts</button></>}
   {mine?.loading&&<p className="muted" role="status">Checking each analyst&apos;s past calls…</p>}
   {mine&&!mine.loading&&(mine.failed||!mine.rows.length?<p className="muted">No dated forecasts from named analysts were found for {symbol}.</p>:<ul className="analyst-people">{mine.rows.map(a=><li key={a.slug}><b>{a.name}</b><span>{a.calls} checked {a.calls===1?"call":"calls"}</span><strong>{a.accuracy.rate===null?"—":Math.round(a.accuracy.rate)+"% within 10%"}</strong></li>)}</ul>)}
   <small className="muted">Checked against real closing prices one year after each target. Free history is incomplete.{mine?.retrievedAt?` Reports fetched from SentiSense ${mine.retrievedAt.slice(0,10)}.`:""}</small>
  </section>
 </div>;
}
