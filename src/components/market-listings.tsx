"use client";
import Link from "next/link";
import {CompanyLogo} from "./company-logo";
import {useCurrency} from "./currency";
import {useSessionQuoteReading} from "./use-session-quotes";
import {normalizeSymbol} from "../lib/data/symbol";
import type {SecListingAssociation} from "../lib/sec/discovery-catalog";
import type {AlpacaMarketEvidence} from "../lib/market/alpaca";
import type {SessionQuote} from "../lib/market/session-quote";
const time=(value:string)=>new Date(value).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})+" EAT";
const pct=(value:number)=> (value>0?"+":"")+value.toFixed(2)+"%";
type Props={rows:SecListingAssociation[];page:number;pages:number;total:number;query:string;sessionOpen?:boolean;extended?:boolean;catalogCount?:number;reason?:string};
function pageLink(page:number,query:string,extended:boolean){return "/market-analysis?"+new URLSearchParams({mode:extended?"extended":"regular",page:String(page),...(query?{q:query}:{})}).toString();}
export function MarketListingsView({rows,page,pages,total,query,sessionOpen=true,extended=false,catalogCount,reason,quotes,snapshots={}}:{quotes:Record<string,SessionQuote>;snapshots?:Record<string,AlpacaMarketEvidence>}&Props){
 const {format}=useCurrency();
 return <section className="panel studio-card" aria-labelledby="market-listings">
  <div className="studio-card-title"><div><h2 id="market-listings">US market listings</h2><p className="studio-meta">{total.toLocaleString("en-US")} matching listings{catalogCount!==undefined?" · "+catalogCount.toLocaleString("en-US")+" in the supported SEC catalog":""}</p></div><span className="studio-chip">{extended ? "Extended hours · observed trades" : sessionOpen ? "Today’s US session" : "Regular session closed"}</span></div>
  <form action="/market-analysis" method="get" className="flex flex-wrap gap-2"><input type="hidden" name="mode" value={extended ? "extended" : "regular"}/><label className="flex-1 min-w-40"><span className="sr-only">Search all listings</span><input className="control w-full" defaultValue={query} name="q" maxLength={80} type="search" placeholder="Search ticker or company, e.g. MU"/></label><button type="submit" className="action">Search</button>{query&&<Link href={pageLink(1,"",extended)} prefetch={false} className="control">Clear</Link>}</form>
  <p className="studio-meta">{extended
    ? "Latest reported pre-market or after-hours trade returned by the existing Alpaca feed for the visible list. Trades retain their timestamp and feed; SIP observations may be delayed."
    : "Regular-session IEX trades versus the prior IEX close. Visible prices refresh once a minute during the regular session."}</p>
  {reason&&<p role="status" className="muted">{reason}</p>}
  {rows.length?<div className="studio-scroll" tabIndex={0} role="region" aria-label="US market listings and paper trades"><table className="data-table">
   <thead><tr>{(extended?["Symbol","Name","Last extended trade","Session","Observed","Paper portfolio"]:["Symbol","Name","Price","Change","Change %","Session","Paper portfolio"]).map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
   <tbody>{rows.map(row=>{
    const q=quotes[row.symbol];
    const trade=snapshots[row.symbol]?.latestTrade;
    const extendedTrade=trade?.session==="pre-market"||trade?.session==="after-hours"?trade:null;
    return <tr key={row.symbol}>
      <th scope="row"><Link href={"/chart/"+encodeURIComponent(row.symbol)} prefetch={false} className="flex items-center gap-2"><CompanyLogo symbol={row.symbol} size={26}/><strong>{row.symbol}</strong></Link></th>
      <td title={row.exchange}>{row.name}</td>
      {extended ? <>
        <td className="tabular-nums">{extendedTrade?format(extendedTrade.price):"Unavailable"}</td>
        <td>{extendedTrade?extendedTrade.session==="pre-market"?"Pre-market":"After-hours":"—"}</td>
        <td>{extendedTrade?<time dateTime={extendedTrade.asOf}>{time(extendedTrade.asOf)} · {snapshots[row.symbol].feed === "delayed_sip" ? "Delayed SIP" : "IEX"}{extendedTrade.status==="stale"?" · Last known":""}</time>:"—"}</td>
      </> : <>
        <td className="tabular-nums">{q?format(q.price):"Unavailable"}</td>
        <td>{q?format(q.price-q.previousClose):"—"}</td>
        <td className="studio-numeric" data-tone={q?q.changePercent>0?"positive":q.changePercent<0?"negative":undefined:undefined}>{q?pct(q.changePercent):"Unavailable"}</td>
        <td>{q?<time dateTime={q.asOf}>{time(q.asOf)}</time>:sessionOpen?"—":"Closed"}</td>
      </>}
      <td>{normalizeSymbol(row.symbol)?<Link href={"/portfolio?symbol="+encodeURIComponent(row.symbol)} prefetch={false} className="control inline-flex whitespace-nowrap" aria-label={"Paper trade "+row.symbol}>Paper trade</Link>:<small className="muted">Unsupported symbol</small>}</td>
    </tr>;
   })}</tbody>
  </table></div>:<p className="studio-empty">No matching listings available.</p>}
  {total>0&&<nav className="flex flex-wrap items-center justify-between gap-2" aria-label="Market listing pages"><span className="studio-meta">{(page-1)*30+1}–{Math.min(page*30,total)} of {total.toLocaleString("en-US")}</span><div className="flex items-center gap-2">{page>1&&<Link href={pageLink(page-1,query,extended)} prefetch={false} className="control">Previous</Link>}<span>Page {page} of {pages}</span>{page<pages&&<Link href={pageLink(page+1,query,extended)} prefetch={false} className="control">Next</Link>}</div></nav>}
 </section>;
}
export function MarketListings(props:Props){
 const {quotes,snapshots}=useSessionQuoteReading(props.rows.map(row=>row.symbol),60_000,props.extended);
 return <MarketListingsView {...props} quotes={quotes} snapshots={snapshots}/>;
}
