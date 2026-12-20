"use client";

import {useEffect,useState} from "react";
import {holdingQuoteSymbols} from "@/lib/portfolio-delayed";
import type {Snapshot} from "@/lib/personal-holdings";
import {portfolioSnowflake,snowflakeCoverageGaps,snowflakeReasonText,type SnowflakeEvidence} from "@/lib/portfolio-snowflake";
import styles from "./portfolio-snowflake.module.css";

const spokes=[
 ["value","Value","How this company’s earnings multiple compares with at least three covered companies in its SEC industry. Lower relative multiples score higher; this is not an estimate of fair value."],
 ["growth","Reported growth","How fast reported annual sales changed from the prior year. Flat sales score 50; growth or shrinkage of 25% reaches the scale limits. No analyst forecasts."],
 ["profitability","Profitability","Reported annual profit margin and free-cash-flow margin get equal weight. A zero margin scores 50; the scale runs from −25% to +25%."],
 ["health","Financial health","Compares liabilities with assets and current assets with current liabilities. Financial-sector and real estate balance sheets are not scored on these rules."],
 ["diversification","Diversification","Shows how spread your recorded value is across identified companies, not across brokers. One company scores zero. It doesn’t look through funds or account for correlated stocks."],
] as const;
type Axis=(typeof spokes)[number][0];
type State={key:string;evidence:SnowflakeEvidence|null};
const emptyIssuers={};
const pct=(v:number)=>new Intl.NumberFormat("en",{style:"percent",maximumFractionDigits:1}).format(v);
const labelScore=(value:number|null)=>value===null?"Unavailable":String(Math.round(value));

const position=(i:number,r:number)=>{
 const angle=(i*2*Math.PI/spokes.length)-Math.PI/2;
 return [160+Math.cos(angle)*r,139+Math.sin(angle)*r] as const;
};
const point=(i:number,scale:number)=>position(i,scale*99).join(",");

export function PortfolioSnowflake({snapshot}:{snapshot:Snapshot}){
 const [selected,select]=useState<Axis>("value");
 const [result,setResult]=useState<State|null>(null);
 const [retry,tryAgain]=useState(0);
 const key=holdingQuoteSymbols(snapshot.rows.map(row=>row.label)).join(",");
 useEffect(()=>{
  if(!key)return;
  const owner=new AbortController();
  fetch("/api/market/portfolio-snowflake",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",signal:owner.signal,body:JSON.stringify({symbols:key.split(",")})})
   .then(async r=>r.ok?(await r.json() as {evidence:SnowflakeEvidence}).evidence:null)
   .then(evidence=>{if(!owner.signal.aborted)setResult({key,evidence});})
   .catch(()=>{if(!owner.signal.aborted)setResult({key,evidence:null});});
  return ()=>owner.abort();
 },[key,retry]);
 const evidence=result?.key===key?result.evidence:null;
 const data=portfolioSnowflake(snapshot.rows,evidence?.issuers??emptyIssuers);
 const scores=spokes.map(([id])=>data.axes[id].score);
 const complete=scores.every(score=>score!==null);
 const [id,title,description]=spokes.find(([axis])=>axis===selected)??spokes[0];
 const reading=data.axes[id];
 const annualSources=id==="growth"?Object.entries(evidence?.growthFilings??{}):[];
 const profitSources=id==="profitability"?Object.entries(evidence?.profitabilityFilings??{}):[];
 const gaps=snowflakeCoverageGaps(snapshot.rows,id,evidence,key?key.split(","):[]);
 return <section className={"d-block "+styles.card} aria-labelledby="snowflake-title">
  <div><span className={styles.kicker}>Portfolio profile</span><h2 id="snowflake-title" className="d-h2">Portfolio Snowflake</h2></div>
  {key&&result?.key!==key&&<p className="d-note" role="status">Checking coverage in Radar’s saved data…</p>}
  {key&&result?.key===key&&!evidence&&<p className="d-note">Current evidence is unavailable. <button className={styles.retry} onClick={()=>tryAgain(n=>n+1)} type="button">Try again</button></p>}
  {!key&&<p className="d-note">Add holdings with exact ticker symbols to see the profile.</p>}
  <div className={styles.layout}>
   <div className={styles.graph}>
    <svg viewBox="0 0 320 282" aria-hidden="true" className={styles.radar}>
     {[.25,.5,.75,1].map(r=><polygon className={styles.grid} key={r} points={spokes.map((_,i)=>point(i,r)).join(" ")}/>)}
     {spokes.map(([axis],i)=><line className={styles.spoke} data-selected={axis===id} key={axis} x1={160} y1={139} x2={position(i,99)[0]} y2={position(i,99)[1]}/>)}
     {complete&&<polygon className={styles.fill} points={scores.map((s,i)=>point(i,(s??0)/100)).join(" ")}/>}
     {!complete&&scores.map((s,i)=>{
      const j=(i+1)%scores.length,next=scores[j];
      return s===null||next===null?null:<polyline key={i} className={styles.segment} points={point(i,s/100)+" "+point(j,next/100)}/>;
     })}
     {scores.map((s,i)=>{
      const [cx,cy]=position(i,s===null?99:s*.99);
      return <circle key={i} className={s===null?styles.unknown:styles.point} cx={cx} cy={cy} r={spokes[i][0]===id?6:4}/>;
     })}
     {spokes.map(([axis,name],i)=>{
      const [x,y]=position(i,114);
      return <text key={axis} x={x} y={y} textAnchor={i===0?"middle":i<3?"start":"end"} dominantBaseline="middle">{i===1?"Growth":i===3?"Health":i===4?"Spread":name}</text>;
     })}
    </svg>
   </div>
   <div className={styles.detail}>
    <div className={styles.axes} role="group" aria-label="Snowflake measures">
     {spokes.map(([axis,name])=><button type="button" aria-pressed={id===axis} key={axis} onClick={()=>select(axis)}>
      <span>{name}</span><strong>{labelScore(data.axes[axis].score)}</strong>
      <small>{pct(data.axes[axis].coverage)} covered</small>
     </button>)}
    </div>
    <h3>{title}</h3>
    <p className="d-note">{description}</p>
    {reading.score===null?<p className="d-note">A score needs evidence for at least 60% of the known recorded value.</p>:<ul className={styles.drivers} aria-label="Largest covered holdings for this measure">
     {reading.largest.map(item=><li key={item.label}><b>{item.label}</b><span>{pct(item.weight)} of known value</span>{id!=="diversification"&&<strong>{Math.round(item.score)}/100</strong>}</li>)}
    </ul>}
    {annualSources.length>0&&<details className={styles.gaps}>
     <summary>Annual filings used for growth</summary>
     <ul aria-label="SEC annual filings used">{annualSources.map(([symbol,filing])=><li key={symbol}>
      <div><b>{symbol}</b><a href={filing.sourceUrl} target="_blank" rel="noreferrer">View SEC filing</a></div>
      <p>Fiscal years ended <time dateTime={filing.latestEnd}>{filing.latestEnd}</time> and <time dateTime={filing.priorEnd}>{filing.priorEnd}</time>. Filed <time dateTime={filing.filed}>{filing.filed}</time>.{filing.longYear?" Includes a 53-week fiscal year.":""}</p>
     </li>)}</ul>
     <p className="d-note">Uses sales as reported. Not adjusted for fiscal-year length, acquisitions, or spin-offs.</p>
    </details>}
    {profitSources.length>0&&<details className={styles.gaps}>
     <summary>Annual filings used for profitability</summary>
     <ul aria-label="SEC annual profitability filings">{profitSources.map(([symbol,filing])=><li key={symbol}>
      <div><b>{symbol}</b><a href={filing.sourceUrl} target="_blank" rel="noreferrer">View SEC filing</a></div>
      <p>Fiscal year ended <time dateTime={filing.latestEnd}>{filing.latestEnd}</time>. Filed <time dateTime={filing.filed}>{filing.filed}</time>.{filing.capexBasis==="productive-assets"?" Uses the company’s reported purchases of productive assets, which may include intangible assets.":""}{filing.longYear?" Covers a 53-week fiscal year.":""}</p>
     </li>)}</ul>
    </details>}
    {gaps.length>0&&<details className={styles.gaps}>
     <summary>{reading.score===null?"Why unavailable?":"What wasn’t covered?"}</summary>
     <p className="d-note">The first blocker for each holding. The largest gaps by known recorded value appear first.</p>
     <ul aria-label={title+" coverage gaps"}>{gaps.map(({label,reason,weight})=><li key={JSON.stringify([label,reason])}>
      <div><b>{label}</b>{weight!==null&&<span>{pct(weight)} of known value</span>}</div><p>{snowflakeReasonText[reason]}</p>
     </li>)}</ul>
    </details>}
   </div>
  </div>
  <details className="d-note"><summary>Data and limits</summary>
   <p>Weighted by the holdings saved on <time dateTime={snapshot.day}>{snapshot.day}</time>, excluding cash. This is a current research view, not a historical grade for that date.</p>
   {evidence&&<p>{evidence.source}. Listing session <time dateTime={evidence.session}>{evidence.session}</time>; snapshot published <time dateTime={evidence.generatedAt}>{evidence.generatedAt.slice(0,10)}</time>. {evidence.fiscalYear&&<>Annual facts {evidence.fiscalYear}; </>}{evidence.balanceSheet&&<>balance sheet {evidence.balanceSheet}; </>}{evidence.fundamentalsFetchedAt&&<>file retrieved <time dateTime={evidence.fundamentalsFetchedAt}>{evidence.fundamentalsFetchedAt.slice(0,10)}</time>.</>}</p>}
   <p>{data.missingValues>0?data.missingValues+" holding(s) have no saved value and aren’t in the coverage denominator. ":""}Unmatched tickers, ETFs, missing facts, and thin peer comparisons aren’t treated as zero. Value uses the latest completed session close with annual earnings, and may be unavailable until the scheduled SEC cache includes current issuer IDs.</p>
  </details>
 </section>;
}
