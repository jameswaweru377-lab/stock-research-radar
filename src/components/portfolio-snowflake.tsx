"use client";

import {useEffect,useId,useRef,useState,type KeyboardEvent} from "react";
import {holdingQuoteSymbols} from "@/lib/portfolio-delayed";
import type {Snapshot} from "@/lib/personal-holdings";
import {lowScore,lowScoreHoldings,minFilingValuePeers,portfolioSnowflake,snowflakeMeaning,snowflakeCoverageGaps,snowflakeReasonText,type SnowflakeEvidence} from "@/lib/portfolio-snowflake";
import styles from "./portfolio-snowflake.module.css";

const spokes=[
 ["value","Value","How this company’s earnings multiple compares with at least five covered companies in its SEC industry, or in its wider industry group when its own has fewer (three in the annual-filing check). Uses full-year figures, because peers’ latest twelve months are not available in bulk. Each holding shows how many it was compared with. A loss-making company is compared on price to sales instead, or on price to book value if it has no sales. Lower relative multiples score higher; this is not an estimate of fair value."],
 ["growth","Reported growth","Average yearly change in reported sales over the last three years, or fewer where fewer are reported, ending at the latest twelve months the company has filed (or its last full year). Flat sales score 50; average growth or shrinkage of 25% a year reaches the scale limits. No analyst forecasts."],
 ["profitability","Profitability","Profit margin and free-cash-flow margin over the latest twelve months filed (or the last full year) get equal weight. Banks and other financial companies use profit margin alone, because their cash flow mostly moves loans and deposits. A zero margin scores 50; the scale runs from −25% to +25%."],
 ["health","Financial health","Compares liabilities with assets, current assets with current liabilities, and cash with debt where the company reports its debt, from its latest filed balance sheet (or the last year end). Financial-sector and real estate balance sheets are not scored on these rules."],
 ["diversification","Diversification","Shows how spread your portfolio value is across identified companies, not across brokers. One company scores zero. It doesn’t look through funds or account for correlated stocks."],
] as const;
type Axis=(typeof spokes)[number][0];
type State={key:string;retry:number;evidence:SnowflakeEvidence|null};
const views=[["chart","Snowflake"],["breakdown","Breakdown"],["low","Low scores"],["evidence","Holdings & evidence"]] as const;
type View=(typeof views)[number][0];
type Profile=ReturnType<typeof portfolioSnowflake>;
const pct=(v:number)=>new Intl.NumberFormat("en",{style:"percent",maximumFractionDigits:1}).format(v);
/** Labels are grouped by SEC filer ("A / B"); a basis applies to the whole group. */
const basisNote=(evidence:SnowflakeEvidence|null,label:string)=>{
 const basis=label.split(" / ").map(symbol=>evidence?.valueBasis?.[symbol]).find(Boolean);
 return basis?(basis==="sales"?" · by price to sales":" · by price to book value"):"";
};
const growthNote=(evidence:SnowflakeEvidence|null,label:string)=>{
 const years=label.split(" / ").map(symbol=>evidence?.twelveMonths?.[symbol]?.growthYears??evidence?.growthFilings?.[symbol]?.years??evidence?.growthYears?.[symbol]).find(Boolean);
 return years?" · "+(years===1?"one year only":years+"-year average"):"";
};
const peersNote=(evidence:SnowflakeEvidence|null,label:string)=>{
 const count=label.split(" / ").map(symbol=>evidence?.valuePeers?.[symbol]??evidence?.valueFilings?.[symbol]?.peers.length).find(n=>typeof n==="number"&&n>0);
 const wider=label.split(" / ").some(symbol=>evidence?.valueWiderIndustry?.[symbol]);
 return count?" · vs "+count+" companies"+(wider?" in its wider industry group":""):"";
};
const cashDebtNote=(evidence:SnowflakeEvidence|null,label:string)=>{
 const used=label.split(" / ").map(symbol=>(evidence?.twelveMonths?.[symbol]?.axes.includes("health")?evidence.twelveMonths[symbol].cashDebt:undefined)??evidence?.healthCashDebt?.[symbol]??(evidence?.healthFilings?.[symbol]?(evidence.healthFilings[symbol].cashDebt!==undefined):undefined)).find(v=>v!==undefined);
 return used===undefined?"":used?" · with cash against debt":" · debt not reported";
};
/** Which period a company measure used: its latest twelve months, or the full-year frames. */
const periodNote=(evidence:SnowflakeEvidence|null,label:string,axis:"growth"|"profitability"|"health")=>{
 const t=label.split(" / ").map(symbol=>evidence?.twelveMonths?.[symbol]).find(v=>v?.axes.includes(axis));
 if(t)return axis==="health"&&t.balanceDate?" · balance sheet at "+t.balanceDate:" · 12 months to "+t.end;
 const year=axis==="health"?evidence?.balanceSheet?.match(/^CY(\d{4})/)?.[1]:evidence?.fiscalYear?.match(/^CY(\d{4})$/)?.[1];
 return year?" · "+(axis==="health"?"year-end "+year:year+" full year"):"";
};
const listHeading=(axis:string,count:number)=>(axis==="diversification"?"Holdings counted":"How each holding scored")+" ("+count+")";
const labelScore=(value:number|null)=>value===null?"Unavailable":String(Math.round(value));

/** Horizontal tablist: automatic activation, with roving focus and wraparound. */
export function snowflakeViewForKey(current:View,key:string):View|null{
 const index=views.findIndex(([view])=>view===current);
 if(key==="Home")return views[0][0];
 if(key==="End")return views[views.length-1][0];
 if(key!=="ArrowLeft"&&key!=="ArrowRight")return null;
 const offset=key==="ArrowLeft"?-1:1;
 return views[(index+offset+views.length)%views.length][0];
}

function SnowflakeMeasurePicker({data,selected,select}:{data:Profile;selected:Axis;select:(axis:Axis)=>void}){
 return <div className={styles.axes} role="group" aria-label="Snowflake measures">
  {spokes.map(([axis,name])=><button type="button" aria-pressed={selected===axis} key={axis} onClick={()=>select(axis)}>
   <span>{name}</span><strong>{labelScore(data.axes[axis].score)}</strong>
   <small>{pct(data.axes[axis].coverage)} covered</small>
  </button>)}
 </div>;
}

const peerCheckLabels=[
 ["deadline","Not received before the deadline"],["fetchFailed","SEC request failed"],
 ["filing","No verified annual earnings"],["basis","Share basis not verified"],["period","Fiscal period outside the allowed window"],
 ["price","Price or earnings multiple unusable"],["duplicate","Duplicate issuer"],
] as const;

const position=(i:number,r:number)=>{
 const angle=(i*2*Math.PI/spokes.length)-Math.PI/2;
 return [160+Math.cos(angle)*r,139+Math.sin(angle)*r] as const;
};
const point=(i:number,scale:number)=>position(i,scale*99).join(",");

function SnowflakeBreakdown({data,marketWeighted}:{data:Profile;marketWeighted:boolean}){
 const basis=marketWeighted?"priced market value":"recorded holdings value";
 const available=spokes.flatMap(([axis,name])=>{
  const reading=data.axes[axis];
  return reading.score===null?[]:[{name,score:reading.score,coverage:reading.coverage}];
 }).sort((a,b)=>b.score-a.score);
 const highest=available[0];
 const highestTies=highest?available.filter(item=>Math.round(item.score)===Math.round(highest.score)):[];
 const missing=spokes.filter(([axis])=>data.axes[axis].score===null);
 return <div className={styles.breakdown}>
  <div className={styles.takeaways}>
   <h3>Key takeaways</h3>
   <ul>
    <li>{available.length+" of "+spokes.length+" measures have enough evidence to score."}</li>
    {highest&&highestTies.length===1&&<li>{highest.name+" has the highest displayed score: "+labelScore(highest.score)+"/100, with "+pct(highest.coverage)+" of "+basis+" covered."}</li>}
    {missing.length>0&&<li>{"Still unavailable: "+missing.map(([axis,name])=>name+" · "+pct(data.axes[axis].coverage)+" covered").join("; ")+"."}</li>}
   </ul>
   <p className="d-note">Scores describe different things. The company measures weight the covered holdings by value, so larger positions can outweigh smaller ones. This is a research summary, not a forecast.</p>
  </div>
  <div className={styles.breakdownAxes}>
   {spokes.map(([axis,name,description])=>{
    const reading=data.axes[axis];
    return <section key={axis} className={styles.breakdownAxis} aria-label={name}>
     <div className={styles.breakdownHead}>
      <h3>{name}</h3>
      <div><strong>{reading.score===null?"Unavailable":name+": "+labelScore(reading.score)+"/100"}</strong><small>{pct(reading.coverage)} of {basis} covered</small></div>
     </div>
     <p className="d-note">{description}</p>
     {reading.score===null&&<p className="d-note">A score needs evidence for at least 60% of {basis}.</p>}
     {snowflakeMeaning(axis,reading).length>0&&<div className={styles.meaning}><h4>What this means for you</h4>{snowflakeMeaning(axis,reading).map(line=><p key={line}>{line}</p>)}</div>}
    </section>;
   })}
  </div>
 </div>;
}

function SnowflakeLowScores({data,evidence,marketWeighted}:{data:Profile;evidence:SnowflakeEvidence;marketWeighted:boolean}){
 const holdings=lowScoreHoldings(data,evidence);
 const name=(axis:string)=>spokes.find(([id])=>id===axis)?.[1]??axis;
 return <div className={styles.breakdown}>
  <p className="d-note">Holdings scoring under {lowScore} on a company measure, and the figures behind each score, from their SEC filings. Written by fixed rules from those figures; a low score describes the past, not a forecast.</p>
  {holdings.length===0?<p className="d-note">No holding scores under {lowScore} on any measure.</p>:
   <div className={styles.breakdownAxes}>{holdings.map(h=><section key={h.label} className={styles.breakdownAxis} aria-label={h.label+" low scores"}>
    <div className={styles.breakdownHead}><h3>{h.label}</h3><small>{pct(h.weight)} of {marketWeighted?"priced market value":"recorded value"}</small></div>
    <ul className={styles.lowList}>{h.items.map(item=><li key={item.axis}><b>{name(item.axis)} {Math.round(item.score)}/100</b>
     <span>{item.reason??"The figures behind this score aren’t available to show."}</span></li>)}</ul>
   </section>)}</div>}
 </div>;
}

export function PortfolioSnowflake({snapshot,marketWeighted=false}:{snapshot:Snapshot;marketWeighted?:boolean}){
 const [selected,select]=useState<Axis>("value");
 const [view,setView]=useState<View>("chart");
 const tabsId=useId();
 const tabButtons=useRef<Partial<Record<View,HTMLButtonElement|null>>>({});
 function navigateTabs(event:KeyboardEvent<HTMLButtonElement>,current:View){
  const next=snowflakeViewForKey(current,event.key);
  if(!next)return;
  event.preventDefault();
  setView(next);
  tabButtons.current[next]?.focus();
 }
 const [result,setResult]=useState<State|null>(null);
 const [retry,tryAgain]=useState(0);
 const key=holdingQuoteSymbols(snapshot.rows.map(row=>row.label)).join(",");
 useEffect(()=>{
  if(!key)return;
  const owner=new AbortController();
  fetch("/api/market/portfolio-snowflake",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",signal:owner.signal,body:JSON.stringify({symbols:key.split(",")})})
   .then(async r=>r.ok?(await r.json() as {evidence:SnowflakeEvidence}).evidence:null)
   .then(evidence=>{if(!owner.signal.aborted)setResult({key,retry,evidence:evidence??null});})
   .catch(()=>{if(!owner.signal.aborted)setResult({key,retry,evidence:null});});
  return ()=>owner.abort();
 },[key,retry]);
 const current=result?.key===key&&result.retry===retry?result:null;
 const heading=<div><span className={styles.kicker}>Portfolio profile</span><h2 id="snowflake-title" className="d-h2">Portfolio Snowflake</h2></div>;
 if(!key||!current?.evidence){
  return <section className={"d-block "+styles.card} aria-labelledby="snowflake-title">
   {heading}
   {!key?<p className="d-note">Add holdings with exact ticker symbols to see the profile.</p>:
    !current?<p className="d-note" role="status">Checking coverage in Radar’s saved data…</p>:
    <p className="d-note">Current evidence is unavailable. <button className={styles.retry} onClick={()=>tryAgain(n=>n+1)} type="button">Try again</button></p>}
  </section>;
 }
 if(marketWeighted&&!snapshot.rows.some(row=>row.valueCents!==null&&row.valueCents>0)){
  return <section className={"d-block "+styles.card} aria-labelledby="snowflake-title">{heading}
   <p className="d-note">No qualifying market values are available to weight the holdings.</p>
  </section>;
 }
 const evidence=current.evidence;
 const data=portfolioSnowflake(snapshot.rows,evidence.issuers);
 const scores=spokes.map(([id])=>data.axes[id].score);
 const complete=scores.every(score=>score!==null);
 const coveredArea=complete?"":scores.flatMap((score,i)=>{
  const j=(i+1)%scores.length,next=scores[j];
  if(score===null||next===null)return [];
  return ["M "+point(0,0)+" L "+point(i,score/100)+" L "+point(j,next/100)+" Z"];
 }).join(" ");
 const [id,title,description]=spokes.find(([axis])=>axis===selected)??spokes[0];
 const reading=data.axes[id];
 const annualSources=view==="evidence"&&id==="growth"?Object.entries(evidence?.growthFilings??{}):[];
 const valueSources=view==="evidence"&&id==="value"?Object.entries(evidence?.valueFilings??{}):[];
 const peerChecks=view==="evidence"&&id==="value"?Object.entries(evidence.valuePeerChecks??{}):[];
 const profitSources=view==="evidence"&&id==="profitability"?Object.entries(evidence?.profitabilityFilings??{}):[];
 const healthSources=view==="evidence"&&id==="health"?Object.entries(evidence?.healthFilings??{}):[];
 const gaps=view==="evidence"?snowflakeCoverageGaps(snapshot.rows,id,evidence,key.split(",")):[];
 return <section className={"d-block "+styles.card} aria-labelledby="snowflake-title">
  {heading}
  <div className={styles.tabs} role="tablist" aria-label="Portfolio Snowflake view">
   {views.map(([key,label])=><button key={key} ref={button=>{tabButtons.current[key]=button;}} type="button" role="tab" id={tabsId+key+"-tab"}
    aria-selected={view===key} aria-controls={tabsId+key+"-panel"} tabIndex={view===key?0:-1}
    onClick={()=>setView(key)} onKeyDown={event=>navigateTabs(event,key)}>{label}</button>)}
  </div>
  <div role="tabpanel" id={tabsId+"chart-panel"} aria-labelledby={tabsId+"chart-tab"} hidden={view!=="chart"} tabIndex={0}>
  {view==="chart"&&<div className={styles.layout}>
   <div className={styles.graph}>
    <svg viewBox="0 0 320 282" aria-hidden="true" className={styles.radar}>
     {[.25,.5,.75,1].map(r=><polygon className={styles.grid} key={r} points={spokes.map((_,i)=>point(i,r)).join(" ")}/>)}
     {spokes.map(([axis],i)=><line className={styles.spoke} key={axis} x1={160} y1={139} x2={position(i,99)[0]} y2={position(i,99)[1]}/>)}
     {complete&&<polygon className={styles.fill} points={scores.map((s,i)=>point(i,(s??0)/100)).join(" ")}/>}
     {coveredArea&&<path className={styles.coveredArea} d={coveredArea}/>}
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
    <p className={styles.graphNote}>Yellow shows scored areas. Hollow markers mean unavailable, not 100.</p>
   </div>
   <div className={styles.detail}>
    <SnowflakeMeasurePicker data={data} selected={id} select={select}/>
    <h3>{title}</h3>
    <p className="d-note">{description}</p>
    {reading.score===null&&<p className="d-note">A score needs evidence for at least 60% of {marketWeighted?"priced market value":"the known recorded value"}.</p>}
   </div>
  </div>}
  </div>
  <div role="tabpanel" id={tabsId+"breakdown-panel"} aria-labelledby={tabsId+"breakdown-tab"} hidden={view!=="breakdown"} tabIndex={0}>
   {view==="breakdown"&&<SnowflakeBreakdown data={data} marketWeighted={marketWeighted}/>}
  </div>
  <div role="tabpanel" id={tabsId+"low-panel"} aria-labelledby={tabsId+"low-tab"} hidden={view!=="low"} tabIndex={0}>
   {view==="low"&&<SnowflakeLowScores data={data} evidence={evidence} marketWeighted={marketWeighted}/>}
  </div>
  <div role="tabpanel" id={tabsId+"evidence-panel"} aria-labelledby={tabsId+"evidence-tab"} hidden={view!=="evidence"} tabIndex={0}>
   {view==="evidence"&&<div className={styles.detail}>
    <SnowflakeMeasurePicker data={data} selected={id} select={select}/>
    <h3>{title}</h3>
    {reading.score===null?<p className="d-note">A score needs evidence for at least 60% of {marketWeighted?"priced market value":"the known recorded value"}.</p>:<>
     <p className={styles.listHead}>{listHeading(id,reading.holdings.length)}</p>
     <ul className={styles.drivers} aria-label={listHeading(id,reading.holdings.length)}>
      {reading.holdings.map(item=><li key={item.label}><b>{item.label}</b><span>{pct(item.weight)} of {marketWeighted?"priced market value":"recorded value"}{id==="value"&&basisNote(evidence,item.label)}{id==="value"&&peersNote(evidence,item.label)}{id==="health"&&cashDebtNote(evidence,item.label)}{(id==="growth"||id==="profitability"||id==="health")&&periodNote(evidence,item.label,id)}{id==="growth"&&growthNote(evidence,item.label)}</span>{id!=="diversification"&&<strong>{Math.round(item.score)}/100</strong>}</li>)}
     </ul>
     <p className="d-note">Each share is that holding’s part of {marketWeighted?"priced market value":"everything you recorded"}, so together they make up the {pct(reading.coverage)} covered, not 100%.</p>
    </>}
    {annualSources.length>0&&<details className={styles.gaps}>
     <summary>Annual filings used for growth</summary>
     <ul aria-label="SEC annual filings used">{annualSources.map(([symbol,filing])=><li key={symbol}>
      <div><b>{symbol}</b><a href={filing.sourceUrl} target="_blank" rel="noreferrer">View SEC filing</a></div>
      <p>{filing.years>1?"Average over "+filing.years+" fiscal years, from the year":"Fiscal year"} ended <time dateTime={filing.priorEnd}>{filing.priorEnd}</time> to the year ended <time dateTime={filing.latestEnd}>{filing.latestEnd}</time>. Filed <time dateTime={filing.filed}>{filing.filed}</time>.{filing.longYear?" Includes a 53-week fiscal year.":""}</p>
     </li>)}</ul>
     <p className="d-note">Uses sales as reported. Not adjusted for fiscal-year length, acquisitions, or spin-offs.</p>
    </details>}
    {valueSources.length>0&&<details className={styles.gaps}>
     <summary>Annual filings used for Value</summary>
     <p className="d-note">These comparisons use reported annual earnings per share and closing prices from the same market session.</p>
     <ul aria-label="SEC annual Value filings">{valueSources.map(([symbol,filing])=><li key={symbol}>
      <div><b>{symbol}</b><a href={filing.sourceUrl} target="_blank" rel="noreferrer">SEC filing · {filing.latestEnd}</a></div>
      {filing.adjustment&&<p>Earnings per share adjusted for the verified share split ({filing.adjustment.factor} new shares per prior share; {filing.adjustment.dates.join(", ")}). Source: {filing.adjustment.source}.</p>}
      <p>Compared with {filing.peers.map(peer=><span key={peer.symbol}> <a href={peer.sourceUrl} target="_blank" rel="noreferrer">{peer.symbol} ({peer.latestEnd})</a>{peer.adjustment?" (split adjusted)":""}</span>)}</p>
     </li>)}</ul>
    </details>}
    {profitSources.length>0&&<details className={styles.gaps}>
     <summary>Annual filings used for profitability</summary>
     <ul aria-label="SEC annual profitability filings">{profitSources.map(([symbol,filing])=><li key={symbol}>
      <div><b>{symbol}</b><a href={filing.sourceUrl} target="_blank" rel="noreferrer">View SEC filing</a></div>
      <p>Fiscal year ended <time dateTime={filing.latestEnd}>{filing.latestEnd}</time>. Filed <time dateTime={filing.filed}>{filing.filed}</time>.{filing.capexBasis==="productive-assets"?" Uses the company’s reported purchases of productive assets, which may include intangible assets.":""}{filing.longYear?" Covers a 53-week fiscal year.":""}</p>
     </li>)}</ul>
    </details>}
    {healthSources.length>0&&<details className={styles.gaps}>
     <summary>Annual filings used for health</summary>
     <ul aria-label="SEC annual balance-sheet filings">{healthSources.map(([symbol,filing])=><li key={symbol}>
      <div><b>{symbol}</b><a href={filing.sourceUrl} target="_blank" rel="noreferrer">View SEC filing</a></div>
      <p>Balance sheet at <time dateTime={filing.balanceDate}>{filing.balanceDate}</time>, the fiscal year end. Filed <time dateTime={filing.filed}>{filing.filed}</time>. Used because Radar’s calendar-year balance-sheet snapshot has no usable figures for this company.{filing.liabilitiesDerived?" Total liabilities aren’t reported as one line, so they are total liabilities and equity less total equity from the same balance sheet.":""}</p>
     </li>)}</ul>
    </details>}
    {gaps.length>0&&<details className={styles.gaps}>
     <summary>{reading.score===null?"Why unavailable?":"What wasn’t covered?"}</summary>
     <p className="d-note">The first blocker for each holding. The largest gaps by {marketWeighted?"priced market value":"known recorded value"} appear first.</p>
     {peerChecks.length>0&&<div>
      <p className="d-note">Peer checks below cover only candidates with a closing price for the same session.</p>
      <ul aria-label="Value peer check breakdown">{peerChecks.map(([symbol,checks])=><li key={symbol}>
       <div><b>{symbol} peer checks</b><span>{checks.accepted} of {minFilingValuePeers} needed</span></div>
       <p>{peerCheckLabels.filter(([key])=>checks[key]>0).map(([key,label])=>label+": "+checks[key]).join("; ")}.</p>
      </li>)}</ul>
     </div>}

     <ul aria-label={title+" coverage gaps"}>{gaps.map(({label,reason,weight})=><li key={JSON.stringify([label,reason])}>
      <div><b>{label}</b>{weight!==null&&<span>{pct(weight)} of known value</span>}</div><p>{snowflakeReasonText[reason]}</p>
     </li>)}</ul>
    </details>}
  <details className="d-note"><summary>Data and limits</summary>
   <p>{marketWeighted?"Weighted by qualifying delayed market values, excluding unpriced holdings and cash.":"Weighted by recorded holdings value, excluding cash."} This is a research view, not a forecast.</p>
   {evidence&&<p>{evidence.source}. Listing session <time dateTime={evidence.session}>{evidence.session}</time>; snapshot published <time dateTime={evidence.generatedAt}>{evidence.generatedAt.slice(0,10)}</time>. {evidence.fiscalYear&&<>Annual facts {evidence.fiscalYear}; </>}{evidence.balanceSheet&&<>balance sheet {evidence.balanceSheet}; </>}{evidence.fundamentalsFetchedAt&&<>file retrieved <time dateTime={evidence.fundamentalsFetchedAt}>{evidence.fundamentalsFetchedAt.slice(0,10)}</time>.</>}</p>}
   <p>{data.missingValues>0?data.missingValues+" holding(s) have no "+(marketWeighted?"qualifying quote":"saved value")+" and aren’t in the coverage denominator. ":""}Unmatched tickers, ETFs, missing facts, and thin peer comparisons aren’t treated as zero. Value uses the latest completed session close with annual earnings, and may be unavailable until the scheduled SEC cache includes current issuer IDs.</p>
  </details>
   </div>}
  </div>
 </section>;
}
