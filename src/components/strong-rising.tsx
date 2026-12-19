import Link from "next/link";
import {CompanyLogo} from "./company-logo";
import {CurrencyAmount} from "./currency";
import {WatchlistButton} from "./watchlist-button";
import {companyName,shortCompanyName} from "../lib/market/company-name";
import {strongRisingNote,strongRisingReason,type StrongRisingFile,type StrongRisingRow} from "../lib/market/strong-rising";

const day=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const dayPct=(n:number|null)=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+Math.abs(n).toFixed(2)+"%";
const ratio=(n:number)=>(n>0?"+":n<0?"−":"")+Math.abs(Math.round(n*100))+"%";
const tone=(n:number|null|undefined)=>n==null||n===0?undefined:n>0?"positive":"negative";

/** One-year price path, weekly closes. */
function Path({values}:{values:number[]}){
 if(values.length<2)return null;const min=Math.min(...values),max=Math.max(...values),w=96,h=26,span=max-min||1;
 const d=values.map((v,i)=>(i?"L":"M")+(i*(w/(values.length-1))).toFixed(1)+" "+(h-2-(v-min)/span*(h-4)).toFixed(1)).join(" ");
 return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="One-year price path"><path d={d} fill="none" stroke="var(--positive,#16a34a)" strokeWidth="1.5"/></svg>;
}

function Table({rows,label}:{rows:StrongRisingRow[];label:string}){
 return <div className="studio-scroll rk-scroll" tabIndex={0} role="region" aria-label={label}><table className="rk-table d-table">
  <thead><tr><th scope="col">#</th><th scope="col">Company</th><th scope="col" data-align="right">Last close</th><th scope="col" data-align="right">Last day</th>
   <th scope="col" data-align="right">1 month</th><th scope="col" data-align="right">3 months</th><th scope="col" data-align="right">12 months</th>
   <th scope="col" data-align="right" title="Latest quarter's revenue against the same quarter a year earlier (SEC filings)">Sales growth</th>
   <th scope="col" data-align="right" title="Net income of the last four quarters against the four before them (SEC filings)">Profit growth</th>
   <th scope="col" data-align="right" title="Deepest fall from a high during the past year: how bumpy the ride has been">Biggest drop, past year</th>
   <th scope="col" data-left>Past year</th><th scope="col"><span className="sr-only">Watchlist</span></th></tr></thead>
  <tbody>{rows.map((r,i)=><tr key={r.symbol}>
   <td><span className="rk-rank">{i+1}</span></td>
   <th scope="row"><Link href={"/stocks/"+encodeURIComponent(r.symbol)} prefetch={false} className="rk-company" title={companyName(r.name)+" · "+strongRisingReason(r)} aria-label={r.symbol+" · "+companyName(r.name)}><CompanyLogo symbol={r.symbol} size={40}/><span className="rk-symbol-stack"><b>{shortCompanyName(r.name)}</b><small>{r.symbol}</small></span></Link></th>
   <td className="rk-num rk-strong"><CurrencyAmount value={r.price}/></td>
   <td className="rk-num" data-tone={tone(r.change1d)}>{dayPct(r.change1d)}</td>
   <td className="rk-num" data-tone={tone(r.r1)}>{ratio(r.r1)}</td>
   <td className="rk-num" data-tone={tone(r.r3)}>{ratio(r.r3)}</td>
   <td className="rk-num" data-tone={tone(r.r12)}>{ratio(r.r12)}</td>
   <td className="rk-num" data-tone="positive">{ratio(r.revenueGrowth)}</td>
   <td className="rk-num" data-tone="positive">{r.profitGrowth>=10?"Turned up":ratio(r.profitGrowth)}</td>
   <td className="rk-num" data-tone={r.biggestDrop<=-0.25?"negative":undefined}>{ratio(r.biggestDrop)}</td>
   <td data-left><Path values={r.sparkline}/></td>
   <td><WatchlistButton symbol={r.symbol} icon/></td>
  </tr>)}</tbody></table></div>;
}

export function StrongRisingList({file}:{file:StrongRisingFile|null}){
 return <>
  <section className="rk-panel" aria-label="Strong and rising">
   <p className="d-note" role="note" style={{padding:"12px 16px"}}><b>Bumpy ride.</b> {strongRisingNote}</p>
   {file&&file.rows.length?<Table rows={file.rows} label="Strong and rising table"/>
    :<p className="muted p-4 text-sm">{file?"No company passes every check today.":"The list is being prepared. It is built after each trading day."}</p>}
   <p className="d-note" style={{padding:"12px 16px"}}>Up over 1, 3, 6 (10%+) and 12 months (25%+), above the 200-day average, within 15% of the 1-year high, profitable, sales up 10%+ and profit up on a year earlier. Ordered by 3-, 6- and 12-month gains and sales and profit growth. The score out of 100 only compares the companies that passed with each other.{file?" "+file.passed+" of "+file.evaluated.toLocaleString("en-US")+" liquid US stocks worth $300M+ pass · close of "+day(file.session)+".":""}</p>
  </section>
  {file&&file.tiny.length>0&&<section className="rk-panel" aria-label="Tiny fast risers watch list" style={{marginTop:24}}>
   <header style={{padding:"12px 16px"}}><h2 className="d-h2">Tiny fast risers: watch list only</h2>
    <p className="d-note">Companies worth under $300 million that pass the same checks. In the test this group lost money even before trading costs, and about 1 in 10 fell 20% or more the next month. Stocks under $5 are not covered.</p></header>
   <Table rows={file.tiny} label="Tiny fast risers table"/>
  </section>}
 </>;
}
