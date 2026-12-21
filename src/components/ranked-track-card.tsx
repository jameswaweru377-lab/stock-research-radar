import type {RankedTrackView} from "@/lib/market/listing-snapshot.server";
import {publication} from "../lib/market/ranked-track";

const day=(iso:string)=>new Date(iso.slice(0,10)+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const pct=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+Math.abs(n*100).toFixed(1)+"%";
const tone=(n:number|null|undefined)=>n==null||n===0?undefined:n>0?"positive":"negative";
const Pct=({v,unavailable=false}:{v:number|null|undefined;unavailable?:boolean})=><span className={tone(v)}>{v==null&&unavailable?"Unavailable":pct(v)}</span>;

/** The recorded practice basket, after costs, vs SPY. It is not today's top selection. */
function SincePublication({record}:{record:RankedTrackView["published"]}){
 const basket=record?.baskets.at(-1),mark=record?.mark;
 if(!basket)return <p className="d-note"><b>Since publication:</b> pending. No ranking with a verified publication time has been recorded.</p>;
 return <div><p className="d-note"><b>Since publication.</b> {"Data through "+day(basket.publication.asof)+". "+publication(basket.publication.publishedAt,null)+". Simulated entry: "+day(basket.entry)+" open."}</p>
  <p className="text-xs">{mark?.status==="ok"?<>Portfolio after costs <Pct v={mark.net}/> · SPY (no costs) <Pct v={mark.spy}/> · to {day(mark.asOf!)}</>:(mark?.status==="unavailable"?"Unavailable. ":"Pending. ")+(mark?.reason??"")}</p>
  {record!.baskets.filter(b=>b.result).map(b=><p className="text-xs muted" key={b.entry}>{day(b.entry)} open → {day(b.result!.to)} open: portfolio after costs <Pct v={b.result!.net}/>, SPY (no costs) <Pct v={b.result!.spy}/></p>)}
 </div>;
}

export function RankedTrackCard({view}:{view:RankedTrackView|null}){
 if(!view)return <section className="ranked-track" aria-label="Live track record"><h2 className="d-h2">Practice portfolio</h2><p>Figures appear after a ranking and completed trading session are available.</p></section>;
 const {track,totals}=view,cur=track.current,mtd=cur.mtd,strict=!!track.industryPolicyFrom;
 const matched=totals.matchedPeriods??totals.periods,source=cur.source,capped=strict&&cur.asof>=track.industryPolicyFrom!;
 const held=cur.holdings.map(h=>h.symbol+(cur.bought.includes(h.symbol)?" (new)":" (retained)"));
 return <section className="ranked-track" aria-label="Live track record" title={track.method}>
  <h2 className="d-h2">Practice portfolio: recorded holdings</h2><p>A retrospective comparison since {day(track.startedAt)}, after trading costs. It enters at the ranking-date close, which can precede publication, so it is not a price you could have traded and not a forward result.</p>
  <p className="d-note">{"Data through "+day(cur.asof)+". "+(source?publication(source.publishedAt,source.generatedAt)+(source.code?", code "+source.code:"")+".":"The saved record does not say which ranking file produced this basket, or when it was published.")+" Simulated entry: "+day(cur.asof)+" close."}</p>
  {track.industryPolicyFrom&&<p className="d-note">From {day(track.industryPolicyFrom)}, holdings are capped at three per known industry. Earlier periods retain the previous rules.</p>}
  <div className="ranked-track-grid">
   <div><span className="muted text-xs">This month (since {day(cur.asof)}{mtd.asOf?" to "+day(mtd.asOf):""})</span><strong><Pct v={mtd.net} unavailable={strict&&mtd.asOf!==null}/></strong><span className="text-xs">SPY (no costs) <Pct v={mtd.spy} unavailable={strict&&mtd.asOf!==null}/></span></div>
   <div><span className="muted text-xs">Since start</span><strong><Pct v={totals.portfolio} unavailable={strict}/></strong><span className="text-xs">SPY (no costs) <Pct v={totals.spy} unavailable={strict}/></span></div>
   <div><span className="muted text-xs">Months ahead of the S&amp;P 500</span><strong>{matched?totals.beatSpy+" of "+matched:"—"}</strong><span className="text-xs muted">{totals.periods?"closed months with both returns":"first month still open"}</span></div>
  </div>
  {strict&&totals.portfolio===null&&(mtd.asOf||track.periods.length>0)&&<p className="d-note">The combined return is unavailable because at least one portfolio or S&amp;P 500 mark is missing.</p>}
  {track.periods.length>0&&<table className="ranked-track-table text-xs"><thead><tr><th scope="col">Month</th><th scope="col">Portfolio after costs</th><th scope="col">SPY (no costs)</th><th scope="col">Swaps</th></tr></thead>
   <tbody>{[...track.periods].reverse().map(p=><tr key={p.to}><td>{day(p.from)} → {day(p.to)}</td><td><Pct v={p.net} unavailable={strict&&p.from>=track.industryPolicyFrom!}/></td><td><Pct v={p.spy} unavailable={strict&&p.from>=track.industryPolicyFrom!}/></td><td>{p.bought.length}</td></tr>)}</tbody></table>}
  <SincePublication record={view.published}/>
  <details className="text-xs"><summary>Recorded holdings: {cur.holdings.length} of 20 ({cur.bought.length} new, {cur.sold.length} sold)</summary>
   <p>{held.join(" · ")}</p>
   <p className="muted">{"Set by the "+(capped?"industry cap and top-40 buffer":"earlier top-40 buffer, with no industry cap")+" rule. It can differ from the Top selection and the full browse order above: a holding stays while it ranks in the top 40, and a ranking re-published for the same date does not change the basket."}</p>
   {cur.sold.length>0&&<p className="muted">Sold at this ranking: {cur.sold.join(", ")}</p>}
   <p className="muted">{track.method} Past results do not promise future returns.</p>
  </details>
 </section>;
}
