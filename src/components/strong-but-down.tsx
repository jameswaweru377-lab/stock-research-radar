import Link from "next/link";
import {CompanyLogo} from "./company-logo";
import {CurrencyAmount} from "./currency";
import {WatchlistButton} from "./watchlist-button";
import {companyName,shortCompanyName} from "../lib/market/company-name";
import {strongButDownNote,strongButDownReason,type StrongButDownFile} from "../lib/market/strong-but-down";

const day=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const dayPct=(n:number|null)=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+Math.abs(n).toFixed(2)+"%";
const tone=(n:number|null|undefined)=>n==null||n===0?undefined:n>0?"positive":"negative";

/** One-year price path, weekly closes. */
function Path({values}:{values:number[]}){
 if(values.length<2)return null;const min=Math.min(...values),max=Math.max(...values),w=96,h=26,span=max-min||1;
 const d=values.map((v,i)=>(i?"L":"M")+(i*(w/(values.length-1))).toFixed(1)+" "+(h-2-(v-min)/span*(h-4)).toFixed(1)).join(" ");
 return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="One-year price path"><path d={d} fill="none" stroke="var(--negative,#dc2626)" strokeWidth="1.5"/></svg>;
}

export function StrongButDownList({file}:{file:StrongButDownFile|null}){
 return <section className="rk-panel" aria-label="Strong but down">
  {file&&file.rows.length?<div className="studio-scroll rk-scroll" tabIndex={0} role="region" aria-label="Strong but down table"><table className="rk-table d-table">
   <thead><tr><th scope="col">#</th><th scope="col">Company</th><th scope="col" data-align="right">Last close</th><th scope="col" data-align="right">Last day</th>
    <th scope="col" data-align="right" title="How far the last close is below the highest price of the past year">Below 1-year high</th>
    <th scope="col" data-left>Past year</th><th scope="col" data-left>Why it is listed</th>
    <th scope="col" data-align="right" title="Score on the monthly Ranked list, 0–100">Ranked score</th><th scope="col"><span className="sr-only">Watchlist</span></th></tr></thead>
   <tbody>{file.rows.map((r,i)=><tr key={r.symbol}>
    <td><span className="rk-rank">{i+1}</span></td>
    <th scope="row"><Link href={"/stocks/"+encodeURIComponent(r.symbol)} prefetch={false} className="rk-company" title={companyName(r.name)} aria-label={r.symbol+" · "+companyName(r.name)}><CompanyLogo symbol={r.symbol} size={40}/><span className="rk-symbol-stack"><b>{shortCompanyName(r.name)}</b><small>{r.symbol}</small></span></Link></th>
    <td className="rk-num rk-strong"><CurrencyAmount value={r.price}/></td>
    <td className="rk-num" data-tone={tone(r.change1d)}>{dayPct(r.change1d)}</td>
    <td className="rk-num" data-tone="negative" title={"1-year high $"+r.yearHigh.toFixed(2)+" · 200-day average $"+r.sma200.toFixed(2)}>−{Math.round(-r.fromHigh*100)}%</td>
    <td data-left><Path values={r.sparkline}/></td>
    <td data-left className="rk-industry">{strongButDownReason(r)}</td>
    <td className="rk-num"><span className="rk-score">{Math.round(r.rankedScore)}</span></td>
    <td><WatchlistButton symbol={r.symbol} icon/></td>
   </tr>)}</tbody></table></div>
   :<p className="muted p-4 text-sm">{file?"No company passes every check today.":"The list is being prepared. It is built after each trading day."}</p>}
  <p className="d-note" style={{padding:"12px 16px"}}>{strongButDownNote}{file?" "+file.passed+" of "+file.evaluated.toLocaleString("en-US")+" liquid US stocks pass · close of "+day(file.session)+(file.rankedAsOf?" · Ranked scores of "+day(file.rankedAsOf):"")+".":""}</p>
 </section>;
}
