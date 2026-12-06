"use client";
import Link from "next/link";
import {CompanyLogo} from "./company-logo";
import {useCurrency} from "./currency";
import {useSessionQuoteReading} from "./use-session-quotes";
import {MARKET_PAGE_SIZE, type MarketListing} from "../lib/market/listing-browser";
import {normalizeSymbol} from "../lib/data/symbol";
import type {AlpacaMarketEvidence} from "../lib/market/alpaca";
import type {SessionQuote} from "../lib/market/session-quote";
const time=(value:string)=>new Date(value).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})+" EAT";
const volume = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const pct=(value:number)=> (value>0?"+":"")+value.toFixed(2)+"%";
type Props={rows:MarketListing[];page:number;pages:number;total:number;query:string;sessionOpen?:boolean;extended?:boolean;catalogCount?:number;source?:string;reason?:string};
function pageLink(page:number,query:string,extended:boolean){return "/market-analysis?"+new URLSearchParams({mode:extended?"extended":"regular",page:String(page),...(query?{q:query}:{})}).toString();}
export function MarketListingsView({rows,page,pages,total,query,sessionOpen=true,extended=false,catalogCount,source,reason,quotes,snapshots={}}:{quotes:Record<string,SessionQuote>;snapshots?:Record<string,AlpacaMarketEvidence>}&Props){
 const {format}=useCurrency();
 return <section className="panel studio-card" aria-labelledby="market-listings">
  <div className="studio-card-title"><div><h2 id="market-listings">US market listings</h2><p className="studio-meta">{total.toLocaleString("en-US")} matching listings{catalogCount!==undefined?" · "+catalogCount.toLocaleString("en-US")+" in directory":""}{source&&<> · {source}</>}</p></div><span className="studio-chip">{extended ? "Extended hours · latest observations" : sessionOpen ? "Latest market data" : "Last available market data"}</span></div>
  <form action="/market-analysis" method="get" className="flex flex-wrap gap-2"><input type="hidden" name="mode" value={extended ? "extended" : "regular"}/><label className="flex-1 min-w-40"><span className="sr-only">Search all listings</span><input className="control terminal-theme-control w-full" defaultValue={query} name="q" maxLength={80} type="search" placeholder="Search ticker or company, e.g. MU"/></label><button type="submit" className="action">Search</button>{query&&<Link href={pageLink(1,"",extended)} prefetch={false} className="control">Clear</Link>}</form>
  {reason&&<p role="status" className="muted">{reason}</p>}
  {rows.length?<div className="studio-scroll" tabIndex={0} role="region" aria-label="US market listings and paper trades"><table className="data-table">
   <thead><tr>
    <th scope="col">Symbol</th><th scope="col">Name</th><th scope="col">{extended?"Extended price":"Price"}</th>
    <th scope="col">Change % <details className="terminal-column-help"><summary aria-label="How change is calculated">ⓘ</summary><span>{extended
      ? "Change from the provider’s reference close. Pre-market and after-hours SIP data may be delayed. Overnight midpoints are indicative."
      : "Regular-session price versus the provider’s previous daily close. When closed, the latest observed daily close is compared with the preceding close where available."}</span></details></th>
    {!extended&&<th scope="col">Daily volume</th>}<th scope="col">Observed</th><th scope="col">Paper portfolio</th>
   </tr></thead>
   <tbody>{rows.map(row=>{
    const q=quotes[row.symbol];
    const snapshot=snapshots[row.symbol];
    const trade=snapshot?.latestTrade;
    const extendedTrade=trade && ["pre-market","after-hours","overnight"].includes(trade.session) ? trade : null;
    const extendedQuote=q && (q.session === "pre-market" || q.session === "after-hours" || q.session === "overnight") ? q : null;
    const observation=extendedQuote ?? extendedTrade;
    const daily=snapshot?.feed!=="overnight"?snapshot?.dailyBar:null;
    const previous=snapshot?.previousDailyBar;
    const currentRegular = sessionOpen && (!q?.session || q.session==="regular") ? q : null;
    const lastRegularTrade = !sessionOpen && (!q?.session || q.session==="regular") ? q : null;
    const completedChange = daily && previous && previous.close>0 ? (daily.close/previous.close-1)*100 : null;
    const observedPrice = extended ? observation?.price : currentRegular?.price ?? daily?.close ?? lastRegularTrade?.price;
    const change = extended ? extendedQuote?.changePercent ?? null
      : currentRegular ? currentRegular.changePercent : daily ? completedChange : lastRegularTrade?.changePercent ?? null;
    const observedAt = extended ? observation?.asOf : currentRegular?.asOf ?? daily?.asOf ?? lastRegularTrade?.asOf;
    const dailyOnly = !extended && !currentRegular && Boolean(daily);
    const feed=extendedQuote?.feed ?? snapshot?.feed ?? q?.feed;
    const feedLabel=feed === "delayed_sip" ? "Delayed SIP" : feed === "overnight" ? "Overnight feed" : feed ? "IEX" : null;
    const indicative=extended && extendedQuote?.priceKind === "indicative-midpoint";
    const stale=extended ? observation?.status==="stale" : !sessionOpen || currentRegular?.status==="stale";
    return <tr key={row.symbol}>
      <th scope="row"><Link href={"/chart/"+encodeURIComponent(row.symbol)} prefetch={false} className="flex items-center gap-2"><CompanyLogo symbol={row.symbol} size={26}/><strong>{row.symbol}</strong></Link></th>
      <td title={row.exchange}>{row.name}</td>
      <td className="tabular-nums">{observedPrice!=null?format(observedPrice):"—"}{indicative&&<small className="muted block">Indicative midpoint</small>}</td>
      <td className="studio-numeric" data-tone={change===null?undefined:change>0?"positive":change<0?"negative":undefined}>{change!==null?pct(change):"—"}</td>
      {!extended&&<td>{daily?.volume!=null?volume.format(daily.volume):"—"}</td>}
      <td>{observedAt?<><time dateTime={observedAt}>{dailyOnly?new Date(observedAt).toLocaleDateString("en-KE",{timeZone:"America/New_York",month:"short",day:"numeric"}):time(observedAt)}</time>
        <small className="muted block">{[extended?observation?.session:null,feedLabel,stale?"Last known":null].filter(Boolean).join(" · ")}</small></>:"—"}</td>
      <td>{normalizeSymbol(row.symbol)?<Link href={"/portfolio?symbol="+encodeURIComponent(row.symbol)} prefetch={false} className="terminal-paper-trade" aria-label={"Paper trade "+row.symbol}>Paper trade</Link>:<small className="muted">Unsupported symbol</small>}</td>
    </tr>;
   })}</tbody>
  </table></div>:<p className="studio-empty">No matching listings available.</p>}
  {total>0&&<nav className="flex flex-wrap items-center justify-between gap-2" aria-label="Market listing pages"><span className="studio-meta">{(page-1)*MARKET_PAGE_SIZE+1}–{Math.min(page*MARKET_PAGE_SIZE,total)} of {total.toLocaleString("en-US")}</span><div className="flex items-center gap-2">{page>1&&<Link href={pageLink(page-1,query,extended)} prefetch={false} className="control">Previous</Link>}<span>Page {page} of {pages}</span>{page<pages&&<Link href={pageLink(page+1,query,extended)} prefetch={false} className="control">Next</Link>}</div></nav>}
 </section>;
}
export function MarketListings(props:Props){
 const {quotes,snapshots}=useSessionQuoteReading(props.rows.map(row=>row.symbol),60_000);
 return <MarketListingsView {...props} quotes={quotes} snapshots={snapshots}/>;
}
