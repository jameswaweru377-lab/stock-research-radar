import { MARKET_VIEW_SIZE } from "@/lib/market/listing-browser";
import {formatFact,factProvenance,factLabels} from "@/lib/facts/format";
import {MarketsFilterControls} from "@/components/markets-filter-controls";
import {AutoSearchForm} from "@/components/auto-search-form";
import {MarketsTrend} from "@/components/markets-trend";
import {parseListingFilters,listingFilterParams} from "@/lib/market/listing-browser";
import Link from "next/link";
import {DismissibleDetails} from "@/components/dismissible-details";
import {phaseLabels,type Phase,type ExtendedPage,thin} from "@/lib/market/extended-listings";
import {marketSessionState,marketSessionTradingDate} from "@/lib/studio/market-session";
import {CompanyLogo} from "@/components/company-logo";
import styles from "./markets.module.css";
type Raw=Record<string,string|string[]|undefined>;
const base="/market-analysis";
const time=(value:string)=>new Date(value).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false})+" EAT";
const compact=new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:2});
const price=(value:number|null)=>value===null?"Unavailable":new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:4}).format(value);
export function SessionTabs({mode,q}:{mode:Phase|"regular";q?:string}){
 return <nav className={styles.sessionTabs} aria-label="Trading sessions">{Object.entries(phaseLabels).map(([key,label])=><Link prefetch={false} key={key} aria-current={mode===key?"page":undefined} href={base+"?"+new URLSearchParams({mode:key,...(q?{q}:{})})}>{label}</Link>)}</nav>;
}
export function ExtendedListings({phase,data,raw}:{phase:Phase;data:ExtendedPage|null;raw:Raw}){
 const sort=raw.sort==="volume"||raw.sort==="dollarVolume"||raw.sort==="normalDayVolume"?raw.sort:"change";
 const filters=parseListingFilters(raw);
 const quick=typeof raw.quick==="string"?raw.quick:"";
 const showThin=raw.thin==="1",q=typeof raw.q==="string"?raw.q:"";
 function link(updates:Record<string,string>){
  const next={mode:phase,q,sort,quick,...listingFilterParams(filters),thin:showThin?"1":"0",page:"1",...updates};
  return base+"?"+new URLSearchParams(next);
 }
 const sortLink=(key:string,label:string)=><Link href={link({sort:key,quick:quick==="active"?"":quick})} prefetch={false}>{label}{sort===key?" ↓":""}</Link>;
 const now=new Date(),stale=data&&marketSessionState(now)===phase&&(data.session!==marketSessionTradingDate(now)||now.valueOf()-Date.parse(data.asOf)>45*60000);
 const sortLabels={change:"Change %",volume:"Volume",dollarVolume:"Dollar volume",normalDayVolume:factLabels.normalDayVolume} as const;
 const showLabels=[["","All"],["gainers","Gainers"],["losers","Losers"],["active","Most active"]] as const;
 const active=(quick?1:0)+(sort!=="change"?1:0)+(showThin?1:0);
 return <section className="panel studio-card markets-listings-panel" aria-label={phaseLabels[phase]+" listings"}>
  <h2 className="sr-only">{phaseLabels[phase]}</h2>
  <AutoSearchForm action={base} className={styles.searchRow+" market-search-row"}><MarketsFilterControls mode={phase} filters={filters} sectors={data?.sectors??Object.keys(data?.marketContext?.sectors??{})} query={q}/><input type="hidden" name="sort" value={sort}/><input type="hidden" name="quick" value={quick}/><input type="hidden" name="thin" value={showThin?"1":"0"}/>
   <label className="flex-1 min-w-0"><span className="sr-only">Search {phaseLabels[phase]}</span><input className="control w-full" name="q" type="search" defaultValue={q} maxLength={80} placeholder="Search markets…"/></label>
   <DismissibleDetails className={styles.dropdown}><summary className="control">Filters{active?" · "+active:""} ▾</summary><div className={styles.filterPanel}>
    <p>Sort by</p><div>{(Object.keys(sortLabels) as (keyof typeof sortLabels)[]).map(key=><Link key={key} prefetch={false} aria-current={sort===key?"true":undefined} href={link({sort:key,quick:quick==="active"?"":quick})}>{sortLabels[key]}</Link>)}</div>
    <p>Show</p><div>{showLabels.map(([key,label])=><Link key={label} prefetch={false} aria-current={quick===key?"true":undefined} href={link({quick:key,sort:key==="active"?"dollarVolume":key?"change":sort})}>{label}</Link>)}</div>
    <p>Tiny trades</p><div><Link prefetch={false} aria-current={!showThin?"true":undefined} href={link({thin:"0"})}>Hide</Link><Link prefetch={false} aria-current={showThin?"true":undefined} href={link({thin:"1"})}>Show</Link></div>
   </div></DismissibleDetails>
  </AutoSearchForm>
  {data?.status==="ok"&&<p className="sr-only">{data.source} · 15 min delay · {time(data.asOf)}{stale?" · not updated recently":""}</p>}
  {!data||data.status==="unavailable"?<p role="status">{data?.reason??"Unavailable"}</p>:!data.rows.length?<p role="status">No matching session trades.</p>:<div className={styles.extendedScroll}><table className={styles.table+" "+styles.extendedTable}><thead><tr><th>#</th><th>Logo</th><th>Symbol</th><th>Price</th><th>{sortLink("change","Change %")}</th><th>{sortLink("volume","Session volume")}</th><th>{sortLink("dollarVolume","Dollar volume")}</th><th>{sortLink("normalDayVolume",factLabels.normalDayVolume)}</th><th>Trades</th><th>Regular close</th><th>Sector</th><th>5-day trend</th></tr></thead><tbody>{data.rows.map((row,index)=><tr key={row.symbol} className={thin(row)?styles.thin:undefined}><td>{(data.page-1)*MARKET_VIEW_SIZE+index+1}</td><td><CompanyLogo symbol={row.symbol} size={24}/></td><th scope="row"><Link className="radar-market-identity" title={row.name} aria-label={row.symbol+" "+row.name} prefetch={false} href={"/stocks/"+encodeURIComponent(row.symbol)}><strong>{row.symbol}</strong></Link></th><td data-label="Price">{price(row.price)}</td><td data-label="Change %" data-move={row.change==null?undefined:row.change>0?"up":row.change<0?"down":undefined}>{row.change===null?"Unavailable":(row.change>0?"+":"")+row.change.toFixed(2)+"%"}</td><td data-label="Session volume">{compact.format(row.volume)}</td><td data-label="Dollar volume">${compact.format(row.dollarVolume)}</td><td data-label={factLabels.normalDayVolume} title={factProvenance(row.facts?.normalDayVolume)}>{formatFact(row.facts?.normalDayVolume)}</td><td data-label="Trades">{compact.format(row.trades)}</td><td data-label="Regular close">{price(row.regularClose)}</td><td data-label="Sector"><span className="markets-sector-chip">{row.etf?"ETF":row.sector??"Unavailable"}</span></td><td data-label="5-day trend"><MarketsTrend symbol={row.symbol} points={row.sparkline}/></td></tr>)}</tbody></table></div>}
  {data&&<footer className={styles.footer}><span>{data.matches.toLocaleString()} stocks · Page {data.page} of {data.pages}</span><nav className={styles.pagination}>{data.page>1&&<Link className="control" prefetch={false} href={link({page:String(data.page-1)})}>Previous</Link>}{data.page<data.pages&&<Link className="control" prefetch={false} href={link({page:String(data.page+1)})}>Next</Link>}</nav></footer>}
 </section>;
}
