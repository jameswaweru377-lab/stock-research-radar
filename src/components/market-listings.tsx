"use client";
import {companyName} from "../lib/market/company-name";
import {formatFact,factProvenance,factLabels} from "../lib/facts/format";
import Link from "next/link";
import type {CSSProperties,ReactNode} from "react";
import {MarketSymbolRow} from "./market-symbol-row";
import {CompanyLogo} from "./company-logo";
import {useCurrency} from "./currency";
import {useSessionQuoteReading} from "./use-session-quotes";
import {MARKET_PAGE_SIZE,defaultListingSort,defaultListingFilters,listingFilterParams,marketCaps,type ListingFilters,type ListingSort,type ListingSortKey,type MarketListing} from "../lib/market/listing-browser";
import {normalizeSymbol} from "../lib/data/symbol";
import type {AlpacaMarketEvidence} from "../lib/market/alpaca";
import type {SessionQuote} from "../lib/market/session-quote";
const time=(value:string)=>new Date(value).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})+" EAT";
const volume = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
import {formatSessionChange,snapshotCandleChange} from "../lib/market/display-session-change";
type Props={filters?:ListingFilters;sectors?:string[];sort?:ListingSort;rows:MarketListing[];page:number;pages:number;total:number;query:string;sessionOpen?:boolean;extended?:boolean;catalogCount?:number;source?:string;reason?:string;snapshotOnly?:boolean;asOf?:string;sessionDate?:string};
function pageLink(page:number,query:string,extended:boolean,sort?:ListingSort,filters:ListingFilters=defaultListingFilters){return "/market-analysis?"+new URLSearchParams({mode:extended?"extended":"regular",page:String(page),...listingFilterParams(filters),...(query?{q:query}:{}),...(sort&&(sort.key!==defaultListingSort.key||sort.asc!==defaultListingSort.asc)?{by:sort.key,dir:sort.asc?"asc":"desc"}:{})}).toString();}
export function MarketListingsView({sort,filters=defaultListingFilters,sectors=[],rows,page,pages,total,query,sessionOpen=true,extended=false,catalogCount,source,reason,snapshotOnly=false,asOf,sessionDate,quotes,snapshots={},candleChanges={}}:{candleChanges?:Record<string,NonNullable<ReturnType<typeof snapshotCandleChange>>>;quotes:Record<string,SessionQuote>;snapshots?:Record<string,AlpacaMarketEvidence>}&Props){
 const {format,currency,rate}=useCurrency();
 const covered=(available:(row:MarketListing)=>boolean)=>rows.length>0&&rows.filter(available).length/rows.length>=0.2;
 const showRelative=snapshotOnly||covered(row=>row.session?.relativeVolume!=null);
 const showCap=covered(row=>!row.etf&&row.marketCap!=null&&(currency==="USD"||Boolean(rate)));
 const showSector=snapshotOnly||covered(row=>Boolean(row.sector||row.etf));
 const showTrend=snapshotOnly||covered(row=>row.session?.sparkline?.length===5);
 const current=sort??defaultListingSort,sortable=!extended&&rows.some(row=>row.session);
 const head=(key:ListingSortKey,label:string,title?:string,extra?:ReactNode)=>{
  const active=current.key===key,next:ListingSort=active?{key,asc:!current.asc}:{key,asc:key==="symbol"};
  return <th scope="col" title={title} aria-sort={active&&sortable?(current.asc?"ascending":"descending"):undefined}>{sortable?<Link className="radar-sort-head" prefetch={false} href={pageLink(1,query,extended,next,filters)}>{label}{active&&<span aria-hidden="true">{current.asc?" ↑":" ↓"}</span>}</Link>:label}{extra}</th>;
 };
 const capFormat=new Intl.NumberFormat("en-US",{style:"currency",currency,notation:"compact",maximumFractionDigits:2});
 return <section className="panel studio-card markets-listings-panel" aria-labelledby="market-listings">
  <div className="studio-card-title"><div><h2 id="market-listings">US market listings</h2><p className="studio-meta">{total.toLocaleString("en-US")} matching listings{catalogCount!==undefined?" · "+catalogCount.toLocaleString("en-US")+" in directory":""}{source&&<> · {source}</>}</p></div><span className="studio-chip">{extended ? snapshotOnly?"Extended prices unavailable":"Extended hours · latest observations" : sessionOpen ? "Latest market data" : "Last session"}</span></div>
  <form action="/market-analysis" method="get" className="market-search-row"><input type="hidden" name="mode" value={extended ? "extended" : "regular"}/>{sort&&<><input type="hidden" name="by" value={sort.key}/><input type="hidden" name="dir" value={sort.asc?"asc":"desc"}/></>}{!extended&&<><div className="markets-kind-tabs" role="group" aria-label="Security type">{(["all","stocks","etfs"] as const).map(kind=><Link key={kind} prefetch={false} href={pageLink(1,query,extended,sort,{...filters,kind})} aria-current={filters.kind===kind?"page":undefined}>{kind==="all"?"All US":kind==="stocks"?"Stocks":"ETFs"}</Link>)}</div><input type="hidden" name="kind" value={filters.kind}/><label className="markets-select-label"><span>Sector:</span><select name="sector" aria-label="Sector" defaultValue={filters.sector} key={filters.sector}><option value="">All sectors</option>{[...new Set([...sectors,...(filters.sector?[filters.sector]:[])])].map(sector=><option key={sector}>{sector}</option>)}</select></label><label className="markets-select-label"><span>Market cap:</span><select name="cap" aria-label="Market cap (USD)" defaultValue={filters.cap} key={filters.cap}>{marketCaps.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></>}<label className="flex-1 min-w-40 markets-search-field"><span className="sr-only">Search all listings</span><input className="control terminal-theme-control w-full" defaultValue={query} name="q" maxLength={80} type="search" placeholder="Search markets…"/></label><button type="submit" className="control market-search-submit">Search</button>{query&&<Link href={pageLink(1,"",extended,sort,filters)} prefetch={false} className="control">Clear</Link>}</form>
  {asOf&&<p className="studio-meta"><span className="market-delay-tag" title={"Completed SIP session "+(sessionDate??"Unavailable")}>Last close</span> · <time dateTime={asOf}>{time(asOf)}</time></p>}
  {reason&&<p role="status" className="muted">{reason}</p>}
  {rows.length?<div className="studio-scroll radar-market-table-scroll" tabIndex={0} role="region" aria-label="US market listings"><table className="data-table terminal-market-listings-table radar-market-table" style={{"--market-optional-columns":[showRelative,showCap,showSector,showTrend].filter(Boolean).length} as CSSProperties}>
   <thead><tr>
    <th scope="col">#</th><th scope="col">Logo</th>{head("symbol","Symbol")}<th scope="col">Name</th>{extended?<th scope="col">Extended price</th>:head("price","Price")}
    {head("change","Change %",undefined,<details className="terminal-column-help"><summary aria-label="How change is calculated">ⓘ</summary><span>Completed-session SIP close compared with previous session close (split-adjusted).</span></details>)}
    {head("volume","Volume","Completed-session SIP volume")}
    {showRelative&&head("relativeVolume","Relative volume","Latest completed session versus the previous four completed sessions’ average volume")}
    <th scope="col" title="Price × volume in the last completed session">{factLabels.dollarVolume}</th>{showCap&&<th scope="col">Market cap</th>}{showSector&&<th scope="col">Sector</th>}{showTrend&&<th scope="col">5-day trend</th>}<th scope="col" aria-label="Full chart"></th>
   </tr></thead>
   <tbody>{rows.map((row,index)=>{
    const q=quotes[row.symbol];
    const snapshot=snapshots[row.symbol];
    const trade=snapshot?.latestTrade;
    const extendedTrade=trade && ["pre-market","after-hours","overnight"].includes(trade.session) ? trade : null;
    const extendedQuote=q && (q.session === "pre-market" || q.session === "after-hours" || q.session === "overnight") ? q : null;
    const observation=extendedQuote ?? extendedTrade;
    const daily=snapshot?.feed!=="overnight"?snapshot?.dailyBar:null;
    const currentRegular = sessionOpen && (!q?.session || q.session==="regular") ? q : null;
    const lastRegularTrade = !sessionOpen && (!q?.session || q.session==="regular") ? q : null;
    const candle=candleChanges[row.symbol];
    const verified=candle && snapshot?.minuteBar && (extended ? ["pre-market","after-hours"].includes(snapshot.minuteBar.session) : snapshot.minuteBar.session==="regular") ? candle : null;
    const observedPrice = extended ? observation?.price : currentRegular?.price ?? daily?.close ?? lastRegularTrade?.price;
    const completed=!extended&&(!sessionOpen||snapshotOnly)?row.session:undefined;
    const change=completed?completed.change:verified?.percent??null;
    const points=row.session?.sparkline;
    const spark=points?.length===5?points.map((point,index)=>{
      const low=Math.min(...points),range=Math.max(...points)-low;
      return `${2+index*17},${range?21-(point-low)*18/range:12}`;
    }).join(" "):null;
    const observedAt = verified?.asOf ?? (extended ? observation?.asOf : currentRegular?.asOf ?? daily?.asOf ?? lastRegularTrade?.asOf);
    const dailyOnly = !verified && !extended && !currentRegular && Boolean(daily);
    const feed=extendedQuote?.feed ?? snapshot?.feed ?? q?.feed;
    const feedLabel=feed === "delayed_sip" ? "15-min delayed" : feed === "overnight" ? "Overnight" : feed ? "Live" : null;
    const indicative=!verified && extended && extendedQuote?.priceKind === "indicative-midpoint";
    const stale=extended ? observation?.status==="stale" : !sessionOpen || currentRegular?.status==="stale";
    return <MarketSymbolRow key={row.symbol}>
      <td className="markets-row-rank">{(page-1)*MARKET_PAGE_SIZE+index+1}</td><td className="markets-row-logo"><CompanyLogo symbol={row.symbol} size={24}/></td><th scope="row"><Link href={"/stocks/"+encodeURIComponent(row.symbol)} prefetch={false} title={row.name} aria-label={row.symbol+" "+row.name} className="radar-market-identity"><strong>{row.symbol}</strong></Link></th><td className="markets-row-name" title={row.name}>{companyName(row.name)}</td>
      <td className="tabular-nums">{completed?format(completed.close):verified?format(verified.close):observedPrice!=null?format(observedPrice):"Unavailable"}
       {completed?<small className="muted block market-session-label">Last session · {completed.date}</small>:observedAt?<small className="muted block">{[!sessionOpen&&!extended?"Last session":null,indicative?"Indicative":null,feedLabel,stale&&extended?"Stale":null,dailyOnly?observedAt.slice(0,10):time(observedAt)].filter(Boolean).join(" · ")}</small>:null}</td>
      <td className="studio-numeric" data-move={change===null||change===0?undefined:change>0?"up":"down"} data-tone={change===null?undefined:change>0?"positive":change<0?"negative":undefined}><span className="markets-change-chip">{formatSessionChange(change)}</span></td>
      <td>{row.session?.volume!=null?volume.format(row.session.volume):daily?.volume!=null?volume.format(daily.volume):"Unavailable"}</td>
      {showRelative&&<td>{row.facts?.relativeVolume?formatFact(row.facts.relativeVolume):row.session?.relativeVolume!=null?row.session.relativeVolume.toFixed(2)+"×":"Unavailable"}</td>}
      <td title={factProvenance(row.facts?.dollarVolume)}>{formatFact(row.facts?.dollarVolume)}</td>{showCap&&<td title={row.marketCapAsOf?"Estimated from SEC shares reported "+row.marketCapAsOf:undefined}>{row.etf?"—":row.marketCap!=null&&(currency==="USD"||rate)?capFormat.format(currency==="USD"?row.marketCap:row.marketCap*rate!.rate):"Unavailable"}</td>}
      {showSector&&<td><span className="markets-sector-chip">{row.etf?"ETF":row.sector??"Unavailable"}</span></td>}
      {showTrend&&<td>{spark?<svg width="72" height="24" viewBox="0 0 72 24" role="img" aria-label={row.symbol+" five completed sessions"}><polyline points={spark} fill="none" stroke={points&&points[4]<points[0]?"var(--studio-negative)":"var(--studio-positive)"} strokeWidth="1.5"/></svg>:"Unavailable"}</td>}
      <td className="terminal-market-action-cell">{normalizeSymbol(row.symbol)?<Link href={"/chart/"+encodeURIComponent(row.symbol)} prefetch={false} className="terminal-market-trade radar-market-chart-link" aria-label={"Full chart "+row.symbol} title="Full chart"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M3 3v18h18M6 16l5-6 4 3 6-8"/></svg></Link>:null}</td>
    </MarketSymbolRow>;
   })}</tbody>
  </table></div>:snapshotOnly&&!asOf?null:<p className="studio-empty">No matching listings available.</p>}
  {total>0&&<nav className="flex flex-wrap items-center justify-between gap-2" aria-label="Market listing pages"><span className="studio-meta">{(page-1)*MARKET_PAGE_SIZE+1}–{Math.min(page*MARKET_PAGE_SIZE,total)} of {total.toLocaleString("en-US")}</span><div className="flex items-center gap-2">{page>1&&<Link href={pageLink(page-1,query,extended,sort,filters)} prefetch={false} className="control">Previous</Link>}<span>Page {page} of {pages}</span>{page<pages&&<Link href={pageLink(page+1,query,extended,sort,filters)} prefetch={false} className="control">Next</Link>}</div></nav>}
 </section>;
}
export function MarketListings(props:Props){
 const {quotes,snapshots,candleChanges}=useSessionQuoteReading(props.rows.map(row=>row.symbol),60_000);
 return <MarketListingsView {...props} quotes={quotes} snapshots={snapshots} candleChanges={candleChanges}/>;
}
