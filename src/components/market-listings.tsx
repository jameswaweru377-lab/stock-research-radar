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
type Props={rows:Pick<SecListingAssociation,"symbol"|"name"|"exchange">[];page:number;pages:number;total:number;query:string;sessionOpen?:boolean;extended?:boolean;catalogCount?:number;reason?:string};
function pageLink(page:number,query:string,extended:boolean){return "/market-analysis?"+new URLSearchParams({mode:extended?"extended":"regular",page:String(page),...(query?{q:query}:{})}).toString();}
export function MarketListingsView({rows,page,pages,total,query,sessionOpen=true,extended=false,catalogCount,reason,quotes,snapshots={}}:{quotes:Record<string,SessionQuote>;snapshots?:Record<string,AlpacaMarketEvidence>}&Props){
 const {format}=useCurrency();
 return <section className="panel studio-card" aria-labelledby="market-listings">
  <div className="studio-card-title"><div><h2 id="market-listings">US market listings</h2><p className="studio-meta">{total.toLocaleString("en-US")} matching listings{catalogCount!==undefined?" · "+catalogCount.toLocaleString("en-US")+" in the supported SEC catalog":""}</p></div><span className="studio-chip">{extended ? "Extended hours · observed trades" : sessionOpen ? "Latest market data" : "Last available market data"}</span></div>
  <form action="/market-analysis" method="get" className="flex flex-wrap gap-2"><input type="hidden" name="mode" value={extended ? "extended" : "regular"}/><label className="flex-1 min-w-40"><span className="sr-only">Search all listings</span><input className="control w-full" defaultValue={query} name="q" maxLength={80} type="search" placeholder="Search ticker or company, e.g. MU"/></label><button type="submit" className="action">Search</button>{query&&<Link href={pageLink(1,"",extended)} prefetch={false} className="control">Clear</Link>}</form>
  <p className="studio-meta">{extended
    ? "Latest pre-market, after-hours, or overnight observation. SIP trades may be delayed. Overnight bid/ask midpoints are indicative."
    : "Latest observation and provider timestamp. Change compares the price with the provider’s prior close when available."}</p>
  {reason&&<p role="status" className="muted">{reason}</p>}
  {rows.length?<div className="studio-scroll" tabIndex={0} role="region" aria-label="US market listings and paper trades"><table className="data-table">
   <thead><tr>{(extended?["Symbol","Name","Extended price","Session","Observed","Paper portfolio"]:["Symbol","Name","Price","Change","Change %","Session","Paper portfolio"]).map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
   <tbody>{rows.map(row=>{
    const q=quotes[row.symbol];
    const snapshot=snapshots[row.symbol];
    const trade=snapshot?.latestTrade;
    const extendedTrade=trade && ["pre-market","after-hours","overnight"].includes(trade.session) ? trade : null;
    const extendedQuote=q && (q.session === "pre-market" || q.session === "after-hours" || q.session === "overnight") ? q : null;
    const observation=extendedQuote ?? extendedTrade;
    const observationAt=observation?.asOf ?? null;
    const feed=extendedQuote?.feed ?? snapshot?.feed;
    const feedLabel=feed === "delayed_sip" ? "Delayed SIP" : feed === "overnight" ? "Overnight feed" : feed ? "IEX" : null;
    const indicative=extendedQuote?.priceKind === "indicative-midpoint";
    const observed=q ?? (snapshot?.latestTrade ? {
      price:snapshot.latestTrade.price,previousClose:null,changePercent:null,asOf:snapshot.latestTrade.asOf,
      session:snapshot.latestTrade.session,status:"stale",feed:snapshot.feed,priceKind:"last-trade"
    } as SessionQuote : undefined);
    const change=observed&&observed.previousClose!==null?observed.price-observed.previousClose:null;
    return <tr key={row.symbol}>
      <th scope="row"><Link href={"/chart/"+encodeURIComponent(row.symbol)} prefetch={false} className="flex items-center gap-2"><CompanyLogo symbol={row.symbol} size={26}/><strong>{row.symbol}</strong></Link></th>
      <td title={row.exchange}>{row.name}</td>
      {extended ? <>
        <td className="tabular-nums">{observation?format(observation.price):"—"}{indicative&&<small className="muted block">Indicative midpoint</small>}</td>
        <td>{observation?.session ?? "—"}</td>
        <td>{observationAt?<time dateTime={observationAt}>{time(observationAt)}{feedLabel ? " · " + feedLabel : ""}{observation?.status==="stale"?" · Last known":""}</time>:"—"}</td>
      </> : <>
        <td className="tabular-nums">{observed?format(observed.price):"—"}{observed?.priceKind==="indicative-midpoint"&&<small className="muted block">Indicative midpoint</small>}{observed?.status==="stale"&&<small className="muted block">Last known</small>}</td>
        <td>{change!==null?format(change):"—"}</td>
        <td className="studio-numeric" data-tone={observed&&observed.changePercent!==null?observed.changePercent>0?"positive":observed.changePercent<0?"negative":undefined:undefined}>{observed&&observed.changePercent!==null?pct(observed.changePercent):"—"}</td>
        <td>{observed?<time dateTime={observed.asOf}>{time(observed.asOf)}{observed.session?" · "+observed.session:""}{observed.status==="stale"?" · Last known":""}</time>:"—"}</td>
      </>}
      <td>{normalizeSymbol(row.symbol)?<Link href={"/portfolio?symbol="+encodeURIComponent(row.symbol)} prefetch={false} className="control inline-flex whitespace-nowrap" aria-label={"Paper trade "+row.symbol}>Paper trade</Link>:<small className="muted">Unsupported symbol</small>}</td>
    </tr>;
   })}</tbody>
  </table></div>:<p className="studio-empty">No matching listings available.</p>}
  {total>0&&<nav className="flex flex-wrap items-center justify-between gap-2" aria-label="Market listing pages"><span className="studio-meta">{(page-1)*30+1}–{Math.min(page*30,total)} of {total.toLocaleString("en-US")}</span><div className="flex items-center gap-2">{page>1&&<Link href={pageLink(page-1,query,extended)} prefetch={false} className="control">Previous</Link>}<span>Page {page} of {pages}</span>{page<pages&&<Link href={pageLink(page+1,query,extended)} prefetch={false} className="control">Next</Link>}</div></nav>}
 </section>;
}
export function MarketListings(props:Props){
 const {quotes,snapshots}=useSessionQuoteReading(props.rows.map(row=>row.symbol),60_000);
 return <MarketListingsView {...props} quotes={quotes} snapshots={snapshots}/>;
}
