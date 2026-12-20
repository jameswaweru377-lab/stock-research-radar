import Link from "next/link";
import {CompanyLogo} from "./company-logo";
import {WatchlistButton} from "./watchlist-button";
import styles from "./cheap-stocks.module.css";
import {cheapNote,type CheapFile} from "../lib/market/cheap-stocks";

const day=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const pct=(n:number|null)=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+Math.abs(n).toFixed(1)+"%";
/** Cheap, liquid stocks, nearest their 1-year low first. A research list, not a buy signal. */
export function CheapStocks({file}:{file:CheapFile|null}){
 return <section className="d-block" aria-label="Stocks $5 and under">
  <h2 className="d-h2">Stocks $5 and under</h2>
  <p className="d-note">{cheapNote}</p>
  {file&&file.rows.length?<div className={`d-scroll ${styles.scroll}`} tabIndex={0} role="region" aria-label="Stocks $5 and under table"><table className={`d-table ${styles.table}`}>
   <thead><tr><th scope="col">Stock</th><th scope="col" data-align="right">Last close</th><th scope="col" data-align="right">Last day</th><th scope="col" data-align="right" title="How far the last close is above the lowest price of the past year">Above 1-year low</th><th scope="col"><span className="sr-only">Watchlist</span></th><th scope="col" className={styles.pinned}>Below 1-year high</th></tr></thead>
   <tbody>{file.rows.map(r=><tr key={r.symbol}>
    <th scope="row"><div className={styles.identity}><Link className="d-name" href={"/stocks/"+encodeURIComponent(r.symbol)} prefetch={false}><CompanyLogo symbol={r.symbol} size={30}/><b>{r.symbol}</b></Link>{r.nearLow&&<span className={styles.badge}>Near its 1-year low</span>}</div></th>
    <td data-align="right">${r.price.toFixed(2)}</td>
    <td data-align="right" className={r.change1d && Number.isFinite(r.change1d) ? (r.change1d>0?"d-up":"d-down") : undefined}>{pct(r.change1d)}</td>
    <td data-align="right">{pct(r.fromLow*100)}</td>
    <td><WatchlistButton symbol={r.symbol} icon/></td>
    <td className={styles.pinned}>{pct(r.fromHigh*100)}</td>
   </tr>)}</tbody></table></div>
   :<p className="watch-empty">{file?"No stock passes the checks today.":"The list is being prepared. It is built after each trading day."}</p>}
  {file&&<p className="d-note">Close of {day(file.session)}. {file.rows.length} shown from {file.evaluated.toLocaleString("en-US")} liquid US stocks checked.</p>}
 </section>;
}
