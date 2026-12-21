"use client";
import {RiskCell} from "./market-movers";
import {MarketWhyCell} from "./market-why-cell";
import {rowNotes} from "../lib/facts/mover-risk";
import {MarketsFilterControls} from "./markets-filter-controls";
import {AutoSearchForm} from "./auto-search-form";
import {MarketsTrend} from "./markets-trend";
import {formatFact,factProvenance,factLabels} from "../lib/facts/format";
import Link from "next/link";
import type {CSSProperties,ReactNode} from "react";
import {MarketSymbolRow} from "./market-symbol-row";
import {CompanyLogo} from "./company-logo";
import {useCurrency} from "./currency";
import {useSessionQuoteReading} from "./use-session-quotes";
import {MARKET_PAGE_SIZE,marketCapitalization,marketsDirectorySort,defaultListingFilters,listingFilterParams,type ListingFilters,type ListingSort,type ListingSortKey,type MarketListing} from "../lib/market/listing-browser";
import {normalizeSymbol} from "../lib/data/symbol";
import type {AlpacaMarketEvidence} from "../lib/market/alpaca";
import type {SessionQuote} from "../lib/market/session-quote";
const time=(value:string)=>new Date(value).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})+" EAT";
const volume = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
import {formatSessionChange,snapshotCandleChange} from "../lib/market/display-session-change";
type Props={pageSize?:number;filters?:ListingFilters;sectors?:string[];sort?:ListingSort;rows:MarketListing[];page:number;pages:number;total:number;query:string;sessionOpen?:boolean;extended?:boolean;catalogCount?:number;source?:string;reason?:string;snapshotOnly?:boolean;asOf?:string;sessionDate?:string};
function pageLink(page:number,query:string,extended:boolean,sort?:ListingSort,filters:ListingFilters=defaultListingFilters){return "/market-analysis?"+new URLSearchParams({mode:extended?"extended":"regular",page:String(page),...listingFilterParams(filters),...(query?{q:query}:{}),...(sort&&(sort.key!==marketsDirectorySort.key||sort.asc!==marketsDirectorySort.asc)?{by:sort.key,dir:sort.asc?"asc":"desc"}:{})}).toString();}
export function MarketListingsView({pageSize=MARKET_PAGE_SIZE,sort,filters=defaultListingFilters,sectors=[],rows,page,pages,total,query,sessionOpen=true,extended=false,source,reason,snapshotOnly=false,asOf,sessionDate,quotes,snapshots={},candleChanges={}}:{candleChanges?:Record<string,NonNullable<ReturnType<typeof snapshotCandleChange>>>;quotes:Record<string,SessionQuote>;snapshots?:Record<string,AlpacaMarketEvidence>}&Props){
 const {format,currency,rate}=useCurrency();
 const covered=(available:(row:MarketListing)=>boolean)=>rows.length>0&&rows.filter(available).length/rows.length>=0.2;
 const showRelative=snapshotOnly||covered(row=>row.session?.relativeVolume!=null);
 const showCap=snapshotOnly||covered(row=>marketCapitalization(row)!==null);
 const showSector=snapshotOnly||covered(row=>Boolean(row.sector||row.etf));
 const showTrend=snapshotOnly||covered(row=>row.session?.sparkline?.length===5);
 const current=sort??marketsDirectorySort,sortable=!extended&&(snapshotOnly||rows.some(row=>row.session));
 const head=(key:ListingSortKey,label:string,title?:string,extra?:ReactNode)=>{
  const active=current.key===key,next:ListingSort=active?{key,asc:!current.asc}:{key,asc:key==="symbol"};
  return <th scope="col" title={title} aria-sort={active&&sortable?(current.asc?"ascending":"descending"):undefined}>{sortable?<Link className="radar-sort-head" prefetch={false} href={pageLink(1,query,extended,next,filters)}>{label}{active&&<span aria-hidden="true">{current.asc?" ↑":" ↓"}</span>}</Link>:label}{extra}</th>;
 };
 const capFormat=new Intl.NumberFormat("en-US",{style:"currency",currency,notation:"compact",minimumFractionDigits:0,maximumFractionDigits:2});
 return <section className="panel studio-card markets-listings-panel" aria-labelledby="market-listings">
  <h2 id="market-listings" className="sr-only">US market listings{total>0?` (${total.toLocaleString("en-US")} results)`:""}</h2>
  <AutoSearchForm action="/market-analysis" method="get" className="market-search-row">{sort&&<><input type="hidden" name="by" value={sort.key}/><input type="hidden" name="dir" value={sort.asc?"asc":"desc"}/></>}<MarketsFilterControls mode={extended?"after-hours":"regular"} filters={filters} sectors={sectors} query={query}/><label className="flex-1 min-w-40 markets-search-field"><span className="sr-only">Search all listings</span><input className="control terminal-theme-control w-full" defaultValue={query} name="q" maxLength={80} type="search" placeholder="Search markets…"/></label>{query&&<Link href={pageLink(1,"",extended,sort,filters)} prefetch={false} className="control">Clear</Link>}</AutoSearchForm>
  {reason&&<p role="status" className="muted">{reason}</p>}
  {rows.length?<div className="studio-scroll radar-market-table-scroll markets-directory-scroll" tabIndex={0} role="region" aria-label="US market listings"><table className="data-table terminal-market-listings-table radar-market-table" title={snapshotOnly?["Completed-session prices",sessionDate,asOf,source].filter(Boolean).join(" · "):undefined} style={{"--market-optional-columns":[showRelative,showCap,showSector,showTrend].filter(Boolean).length} as CSSProperties}>
   <thead><tr>
    <th scope="col">#</th><th scope="col">Logo</th>{head("symbol","Symbol")}{extended?<th scope="col">Extended price</th>:head("price","Price")}
    {head("change","Change %",undefined,<details className="terminal-column-help"><summary aria-label="How change is calculated">ⓘ</summary><span>Completed-session SIP close compared with previous session close (split-adjusted).</span></details>)}
    <th scope="col" title="SEC filings since the previous trading day, and today's news">Why</th>
    {head("volume","Volume","Completed-session SIP volume")}
    {showRelative&&head("relativeVolume","Relative volume","Latest completed session versus the previous four completed sessions’ average volume")}
    <th scope="col" title="Price × volume in the last completed session">{factLabels.dollarVolume}</th>{showCap&&head("marketCap","Market cap","Company size from the completed-session listing data")}{showSector&&<th scope="col">Sector</th>}<th scope="col" title="Warnings from SEC filings and corporate actions. Notes, not advice.">Watch out</th>{showTrend&&<th scope="col">5-day trend</th>}<th scope="col" aria-label="Full chart"></th>
   </tr></thead>
   <tbody>{rows.map((row,index)=>{
    const cap=marketCapitalization(row);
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
    const observedAt = verified?.asOf ?? (extended ? observation?.asOf : currentRegular?.asOf ?? daily?.asOf ?? lastRegularTrade?.asOf);
    const dailyOnly = !verified && !extended && !currentRegular && Boolean(daily);
    const feed=extendedQuote?.feed ?? snapshot?.feed ?? q?.feed;
    const feedLabel=feed === "delayed_sip" ? "15-min delayed" : feed === "overnight" ? "Overnight" : feed ? "Live" : null;
    const indicative=!verified && extended && extendedQuote?.priceKind === "indicative-midpoint";
    const stale=extended ? observation?.status==="stale" : !sessionOpen || currentRegular?.status==="stale";
    return <MarketSymbolRow key={row.symbol}>
      <td className="markets-row-rank">{(page-1)*pageSize+index+1}</td><td className="markets-row-logo"><CompanyLogo symbol={row.symbol} size={24}/></td><th scope="row"><Link href={"/stocks/"+encodeURIComponent(row.symbol)} prefetch={false} title={row.name} aria-label={row.symbol+" "+row.name} className="radar-market-identity"><strong>{row.symbol}</strong></Link></th>
      <td className="tabular-nums" title={completed?["Completed session",completed.date,source].filter(Boolean).join(" · "):observedAt?[feedLabel,indicative?"Indicative":null,stale?"Stale":null,dailyOnly?observedAt.slice(0,10):time(observedAt)].filter(Boolean).join(" · "):undefined}>{completed?format(completed.close):verified?format(verified.close):observedPrice!=null?format(observedPrice):"Unavailable"}</td>
      <td className="studio-numeric" data-move={change===null||change===0?undefined:change>0?"up":"down"} data-tone={change===null?undefined:change>0?"positive":change<0?"negative":undefined}><span className="markets-change-chip">{formatSessionChange(change)}</span></td>
      <td className="markets-why"><MarketWhyCell symbol={row.symbol} facts={row.facts}/></td>
      <td>{row.session?.volume!=null?volume.format(row.session.volume):daily?.volume!=null?volume.format(daily.volume):"Unavailable"}</td>
      {showRelative&&<td>{row.facts?.relativeVolume?formatFact(row.facts.relativeVolume):row.session?.relativeVolume!=null?row.session.relativeVolume.toFixed(2)+"×":"Unavailable"}</td>}
      <td title={factProvenance(row.facts?.dollarVolume)}>{formatFact(row.facts?.dollarVolume)}</td>{showCap&&<td title={row.marketCapAsOf?"Estimated from SEC shares reported "+row.marketCapAsOf:undefined}>{row.etf?"—":cap!==null&&(currency==="USD"||rate)?capFormat.format(currency==="USD"?cap:cap*rate!.rate):"Unavailable"}</td>}
      {showSector&&<td><span className="markets-sector-chip" title={row.etf?"Exchange directory ETF classification":row.sector?"Saved issuer sector classification":"Verified sector classification unavailable"}>{row.etf?"ETF":row.sector??"Unavailable"}</span></td>}
      {showTrend&&<td><MarketsTrend symbol={row.symbol} points={row.session?.sparkline}/></td>}
      <td className="markets-watch">{(()=>{const notes=rowNotes({facts:row.facts,price:completed?.close??row.session?.close??0,volume:row.session?.volume,marketCap:row.marketCap},change);return notes.length?<RiskCell notes={notes} seed={index}/>:row.facts?.risk?<span className="muted">No warnings found</span>:"—";})()}</td>
      <td className="terminal-market-action-cell">{normalizeSymbol(row.symbol)?<Link href={"/chart/"+encodeURIComponent(row.symbol)} prefetch={false} className="terminal-market-trade radar-market-chart-link" aria-label={"Full chart "+row.symbol} title="Full chart"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M3 3v18h18M6 16l5-6 4 3 6-8"/></svg></Link>:null}</td>
    </MarketSymbolRow>;
   })}</tbody>
  </table></div>:snapshotOnly&&!asOf?null:<p className="studio-empty">No matching listings available.</p>}
  {total>pageSize&&<nav className="markets-directory-pagination" aria-label="Market listing pages">
   {page>1&&<Link className="markets-page-link" rel="prev" href={pageLink(page-1,query,extended,sort,filters)} prefetch={false}><span aria-hidden="true">←</span> Previous</Link>}
   {page<pages&&<Link className="markets-page-link" rel="next" href={pageLink(page+1,query,extended,sort,filters)} prefetch={false}>Next <span aria-hidden="true">→</span></Link>}
  </nav>}
 </section>;
}
export function MarketListings(props:Props){
 const {quotes,snapshots,candleChanges}=useSessionQuoteReading(props.rows.map(row=>row.symbol),60_000);
 return <MarketListingsView {...props} quotes={quotes} snapshots={snapshots} candleChanges={candleChanges}/>;
}
