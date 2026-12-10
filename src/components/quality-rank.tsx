import type {QualityRank} from "../lib/market/listing-snapshot.server";

const day=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});

/** EWOM quality rank on the stock page: one number, what it is made of, and how well it has been tested. */
export function QualityRankCard({data}:{data:QualityRank}){
 const row=data.row,fwd=data.forward?.score;
 const test="Pre-registered test on 2022–2025, years not used to build it: higher-ranked stocks did better the next month on average (a small edge, t 3.1). It ranks companies; it is not a buy or sell signal.";
 return <section className="radar-overview-section" id="quality-rank" aria-label="Quality rank">
  <div className="radar-overview-section-title"><h2>Quality rank</h2><span className="studio-chip" data-tone="positive" title={test}>Evidence: {data.tier}</span></div>
  {row&&row.score!=null?<>
   <p className="quality-rank-head"><strong className="tabular-nums">{row.score}</strong><span>/100</span>
    <small className="muted">Better than {row.score}% of {data.stocks.toLocaleString("en-US")} US stocks · {row.industry} · as of {day(data.asof)}</small></p>
   <ul className="quality-rank-signals">{Object.entries(data.signalLabels).map(([key,label])=>{const v=row.signals[key];
    return <li key={key}><span>{label}</span>{v==null?<em className="muted">Not available</em>:<span className="quality-rank-bar" title={Math.round(v*100)+" of 100 vs "+(key==="industry_momentum"?"all industries":row.industry+" peers")}><i style={{width:Math.round(v*100)+"%"}}/></span>}</li>;})}</ul>
  </>:<p className="muted">Not ranked this month. A stock needs a price of $5 or more, at least $5M traded a day, an industry and recent SEC filings.</p>}
  <details><summary>How this is ranked</summary><p className="muted text-xs">Built from SEC filings, using only what was public at the time: profit vs assets, profit backed by cash, slow asset growth, few new shares, low interest costs, and the industry&apos;s 12-month trend. Each is ranked against the company&apos;s own industry, then averaged. {test}{fwd&&fwd.n>0?` Check on later months (from Dec 2025): right direction in ${fwd.right_direction??0} of ${fwd.n}.`:" A forward check on later months is running monthly."} Updated monthly.</p></details>
 </section>;
}
