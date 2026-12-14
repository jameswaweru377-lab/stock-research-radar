import type {QualityRank} from "../lib/market/listing-snapshot.server";
import {SinceNotes} from "./since-notes";

const day=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const ratio=(n:number|null|undefined)=>n==null?null:(n>0?"+":n<0?"−":"")+Math.abs(n*100).toFixed(0)+"%";

/** Quality rank on the stock page: one number, what it is made of, and how well it has been tested. */
export function QualityRankCard({data}:{data:QualityRank}){
 const row=data.row,fwd=data.forward?.top20;
 const test="Tested in advance on 2022–2025 and on the 11 months after: the top-ranked stocks beat the average stock. A small edge, not a promise. It ranks companies; it is not a buy or sell signal.";
 const raw=row?.raw,detail:Record<string,string|null>={growth:ratio(raw?.revenue_growth),value:raw?.pe!=null?"P/E "+raw.pe.toFixed(1):null,trend:ratio(raw?.trend_12_1)};
 return <section className="radar-overview-section" id="quality-rank" aria-label="Quality rank">
  <div className="radar-overview-section-title"><h2>Quality rank</h2><span className="studio-chip" data-tone="positive" title={test}>Evidence: {data.tier}</span></div>
  {row&&row.score!=null?<>
   <p className="quality-rank-head"><strong className="tabular-nums">{row.score}</strong><span>/100</span>
    <small className="muted">Better than {row.score}% of {data.stocks.toLocaleString("en-US")} profitable US companies · {row.industry} · as of {day(data.asof)}</small></p>
   <ul className="quality-rank-signals">{Object.entries(data.signalLabels).map(([key,label])=>{const v=row.signals[key];
    return <li key={key}><span>{label}{detail[key]&&<small className="muted"> · {detail[key]}</small>}</span>{v==null?<em className="muted">Not available</em>:<span className="quality-rank-bar" title={Math.round(v*100)+" of 100 vs "+(key==="trend"?"all ranked stocks":row.industry+" peers")}><i style={{width:Math.round(v*100)+"%"}}/></span>}</li>;})}</ul>
   <p className="quality-rank-since text-xs"><span className="muted">Since {day(data.asof)}: </span><SinceNotes row={data.since}/>{!data.since||(!data.since.results.length&&data.since.change==null)?<span className="muted"> not measured yet</span>:null}
    <small className="muted"> · The rank updates monthly; results filed and big falls since then are shown here as notes, not sell signals.</small></p>
  </>:<p className="muted">Not ranked this month{data.reason?": "+data.reason.charAt(0).toLowerCase()+data.reason.slice(1)+".":"."} Only profitable companies priced at $5 or more and trading at least $5M a day are ranked.</p>}
  <details><summary>How this is ranked</summary><p className="muted text-xs">Only companies with a profit over the last 12 months are ranked, on five parts: profit vs assets, revenue growth, value (earnings vs price), 12-month price trend and few new shares, compared with the same industry (price trend: with all stocks). {test}{fwd&&fwd.n>0?` Since the test: the top 20 beat the average stock in ${fwd.right_direction??0} of ${fwd.n} months.`:""} Updated monthly.</p></details>
 </section>;
}
