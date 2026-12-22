import type {QualityRank} from "../lib/market/listing-snapshot.server";
import {SinceNotes} from "./since-notes";

const day=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const ratio=(n:number|null|undefined)=>n==null?null:(n>0?"+":n<0?"−":"")+Math.abs(n*100).toFixed(0)+"%";

/** Quality rank on the stock page: one number, what it is made of, and how well it has been tested. */
export function QualityRankCard({data}:{data:QualityRank}){
 const row=data.row,fwd=data.forward?.top20;
 const wins=fwd?.right_direction;
 const diagnostic=fwd&&Number.isSafeInteger(fwd.n)&&fwd.n>0
  ?wins!==undefined&&Number.isSafeInteger(wins)&&wins>=0&&wins<=fwd.n
   ?` In a retrospective score-only diagnostic the top 20 beat the average stock in ${wins} of ${fwd.n} months.`
   :" Monthly win count unavailable for the retrospective score-only diagnostic."
  :"";
 const test="Earlier studies used different portfolios. Historical results are unverified for this selection.";
 const raw=row?.raw,detail:Record<string,string|null>={growth:ratio(raw?.revenue_growth),value:raw?.pe!=null?"P/E "+raw.pe.toFixed(1):null,trend:ratio(raw?.trend_12_1)};
 return <section className="radar-overview-section" id="quality-rank" aria-label="Quality rank">
  <h2>Quality score</h2>
  {row&&row.score!=null?<>
   <p className="quality-rank-head"><strong className="tabular-nums">{row.score}</strong><span>/100</span>
    <small>Better than {row.score}% of {data.stocks.toLocaleString("en-US")} profitable US companies. Updated {day(data.asof)}. <span title={test}>Evidence: {data.tier}.</span></small></p>
   <ul className="quality-columns">{Object.entries(data.signalLabels).map(([key,label])=>{const v=row.signals[key],cohort=row.cohorts?.[key];
    return <li key={key} data-low={v!=null&&v<.6||undefined} title={v==null?"Not available":Math.round(v*100)+" of 100 against "+(cohort?cohort.n+" "+(cohort.scope==="industry"?row.industry:"market-wide")+" companies"+(cohort.fallback?" (small-industry fallback)":""):"an unverified legacy cohort")}><b>{v==null?"—":Math.round(v*100)}</b><span className="quality-column"><i style={{height:v==null?0:Math.round(v*100)+"%"}}/></span><span>{key==="trend"?"Trend (11 months before the ranking month)":label}{detail[key]&&<small>{detail[key]}</small>}</span></li>;})}</ul>
   <p className="quality-rank-since text-xs"><span className="muted">Since {day(data.asof)}: </span><SinceNotes row={data.since}/>{!data.since||(!data.since.results.length&&data.since.change==null)?<span className="muted"> not measured yet</span>:null}
    <small className="muted"> · The rank updates monthly; results filed and big falls since then are shown here as notes, not sell signals.</small></p>
  </>:<p className="muted">Not ranked this month{data.reason?": "+data.reason.charAt(0).toLowerCase()+data.reason.slice(1)+".":"."} Only profitable companies priced at $5 or more and trading at least $5M a day are ranked.</p>}
  <details><summary>How this is ranked</summary><p className="muted text-xs">Only companies with a profit over the last 12 months are ranked, on five parts: profit vs assets, revenue growth, value (earnings vs price), price trend over the 11 months before the ranking month and few new shares, compared within industry when at least five values exist. Smaller groups and trend use a market-wide rank. {test}{diagnostic} Updated monthly.</p></details>
 </section>;
}
