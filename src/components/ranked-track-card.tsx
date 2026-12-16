import type {RankedTrackView} from "@/lib/market/listing-snapshot.server";

const day=(iso:string)=>new Date(iso.slice(0,10)+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const pct=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+Math.abs(n*100).toFixed(1)+"%";
const tone=(n:number|null|undefined)=>n==null||n===0?undefined:n>0?"positive":"negative";
const Pct=({v}:{v:number|null|undefined})=><span className={tone(v)}>{pct(v)}</span>;

/** Live track record: what the Ranked top 20 has actually done since the record started, after costs, vs SPY. */
export function RankedTrackCard({view}:{view:RankedTrackView|null}){
 if(!view)return <section className="ranked-track" aria-label="Live track record"><h2 className="d-h2">How the top 20 is doing</h2><p>Starts with the 30 Nov 2026 ranking. The first figures appear after the next completed trading day.</p></section>;
 const {track,totals}=view,cur=track.current,mtd=cur.mtd;
 return <section className="ranked-track" aria-label="Live track record" title={track.method}>
  <h2 className="d-h2">How the top 20 is doing</h2><p>A practice portfolio of the top 20 since {day(track.startedAt)}, after trading costs. These are results as they happen, not a test.</p>
  <div className="ranked-track-grid">
   <div><span className="muted text-xs">This month (since {day(cur.asof)}{mtd.asOf?" to "+day(mtd.asOf):""})</span><strong><Pct v={mtd.net}/></strong><span className="text-xs">S&amp;P 500 <Pct v={mtd.spy}/></span></div>
   <div><span className="muted text-xs">Since start</span><strong><Pct v={totals.portfolio}/></strong><span className="text-xs">S&amp;P 500 <Pct v={totals.spy}/></span></div>
   <div><span className="muted text-xs">Months ahead of the S&amp;P 500</span><strong>{totals.periods?totals.beatSpy+" of "+totals.periods:"—"}</strong><span className="text-xs muted">{totals.periods?"closed months":"first month still open"}</span></div>
  </div>
  {track.periods.length>0&&<table className="ranked-track-table text-xs"><thead><tr><th scope="col">Month</th><th scope="col">Top 20 after costs</th><th scope="col">SPY</th><th scope="col">Swaps</th></tr></thead>
   <tbody>{[...track.periods].reverse().map(p=><tr key={p.to}><td>{day(p.from)} → {day(p.to)}</td><td><Pct v={p.net}/></td><td><Pct v={p.spy}/></td><td>{p.bought.length}</td></tr>)}</tbody></table>}
  <details className="text-xs"><summary>Current 20 ({cur.bought.length===20?"first month":cur.bought.length+" new, "+cur.sold.length+" sold"})</summary>
   <p>{cur.holdings.map(h=>h.symbol).join(" · ")}</p>
   {cur.sold.length>0&&<p className="muted">Sold at this ranking (fell out of the top 40): {cur.sold.join(", ")}</p>}
   <p className="muted">{track.method} Past results do not promise future returns.</p>
  </details>
 </section>;
}
