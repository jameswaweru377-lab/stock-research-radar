import {factLabels} from "@/lib/facts/format";
import {MarketsFilterControls} from "@/components/markets-filter-controls";
import {AutoSearchForm} from "@/components/auto-search-form";
import {RiskCell} from "@/components/market-movers";
import {MarketWhyCell} from "@/components/market-why-cell";
import {capOf,sizeWord,rowNotes} from "@/lib/facts/mover-risk";
import {MarketsTrend} from "@/components/markets-trend";
import {parseListingFilters,listingFilterParams} from "@/lib/market/listing-browser";
import Link from "next/link";
import type {CSSProperties} from "react";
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
export function ExtendedListings({phase,data,raw,pageSize}:{phase:Phase;data:ExtendedPage|null;raw:Raw;pageSize:number}){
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
 return <section className={"panel studio-card markets-listings-panel "+styles.card} aria-label={phaseLabels[phase]+" listings"}>
  <header className={styles.cardHead}><div><h2>{phaseLabels[phase]}</h2>{data?.status==="ok"&&<p>{data.source} · 15 min delay · {time(data.asOf)}{stale?" · not updated recently":""}</p>}</div>{data?.status==="ok"&&<span className={styles.liveTag} data-stale={stale?"1":undefined}><i aria-hidden="true"/>{stale?"Not updated recently":"15 min delayed"}</span>}</header>
  <AutoSearchForm action={base} className={styles.searchRow+" market-search-row"}><MarketsFilterControls mode={phase} filters={filters} sectors={data?.sectors??Object.keys(data?.marketContext?.sectors??{})} query={q}/><input type="hidden" name="sort" value={sort}/><input type="hidden" name="quick" value={quick}/><input type="hidden" name="thin" value={showThin?"1":"0"}/>
   {/* search and Filters wrap together, so neither is left alone on a second line */}
   <div className={styles.searchGroup}><label className="flex-1 min-w-0"><span className="sr-only">Search {phaseLabels[phase]}</span><input className="control w-full" name="q" type="search" defaultValue={q} maxLength={80} placeholder="Search markets…"/></label>
   <DismissibleDetails className={styles.dropdown}><summary className="control">Filters{active?" · "+active:""} ▾</summary><div className={styles.filterPanel}>
    <p>Sort by</p><div>{(Object.keys(sortLabels) as (keyof typeof sortLabels)[]).map(key=><Link key={key} prefetch={false} aria-current={sort===key?"true":undefined} href={link({sort:key,quick:quick==="active"?"":quick})}>{sortLabels[key]}</Link>)}</div>
    <p>Show</p><div>{showLabels.map(([key,label])=><Link key={label} prefetch={false} aria-current={quick===key?"true":undefined} href={link({quick:key,sort:key==="active"?"dollarVolume":key?"change":sort})}>{label}</Link>)}</div>
    <p>Tiny trades</p><div><Link prefetch={false} aria-current={!showThin?"true":undefined} href={link({thin:"0"})}>Hide</Link><Link prefetch={false} aria-current={showThin?"true":undefined} href={link({thin:"1"})}>Show</Link></div>
   </div></DismissibleDetails></div>
  </AutoSearchForm>
  {q.trim()&&data?.status==="ok"&&!data.rows.some(r=>r.symbol===q.trim().toUpperCase())&&<p role="status" className={styles.searchHint}>No {phaseLabels[phase].toLowerCase()} trades for “{q.trim()}”. A stock only appears here if it traded in this session. <Link href={"/market-analysis?q="+encodeURIComponent(q.trim())}>Search all listings for “{q.trim()}” →</Link></p>}
  {!data||data.status==="unavailable"?<p role="status">{data?.reason??"Unavailable"}</p>:!data.rows.length?<p role="status">No matching session trades.</p>:(()=>{
    // The gain column is a lane: the further a stock runs, the bigger its move. Square-root scale, so +5% stays visible beside +70%.
    const top=Math.max(1,...data.rows.map(r=>Math.abs(r.change??0)));
    return <div data-fit-rows className={styles.extendedScroll}><table className={styles.table+" "+styles.extendedTable}><thead><tr><th>#</th><th>{sortLink("change","Gain")}</th><th>Why</th><th>Size</th><th>Watch out</th><th>Regular close</th><th>5-day trend</th></tr></thead><tbody>{data.rows.map((row,index)=>{
      const change=row.change,pos=change===null?0:Math.sqrt(Math.abs(change)/top)*72,tone=change===null||change===0?undefined:change>0?"up":"down";
      return <tr key={row.symbol} className={thin(row)?styles.thin:undefined}>
        <td className={styles.rank}>{String((data.page-1)*pageSize+index+1).padStart(2,"0")}</td>
        <td data-label="Gain" data-move={tone}>{(()=>{const hue=[...row.symbol].reduce((n,c)=>n+c.charCodeAt(0),0)*37%360,nf=row.facts?.normalDayVolume,busy=nf?.status==="ok"&&typeof nf.value==="number"&&nf.value>=150;
          return <div className={styles.lane} style={{"--c":"hsl("+hue+" 75% 62%)","--x":pos/72} as CSSProperties}><span className={styles.trail}/><span className={styles.runner}><CompanyLogo symbol={row.symbol} size={34}/><span className={styles.tag}><Link className={styles.sym} title={row.name} prefetch={false} href={"/stocks/"+encodeURIComponent(row.symbol)}>{row.symbol}</Link>{change!==null&&<b>{(change>0?"+":"")+change.toFixed(1)+"%"}</b>}<small>{change===null?"Change unavailable · ":""}{price(row.price)} · ${compact.format(row.dollarVolume)} traded{busy&&<> · <em className={styles.busyTag}>busy night</em></>}</small></span></span></div>;})()}</td>
        <td data-label="Why" className={styles.whyCell}><MarketWhyCell symbol={row.symbol} facts={row.facts}/></td>
        <td data-label="Size">{(()=>{const cap=capOf(row);return row.etf?"ETF":cap===null?"—":<>${compact.format(cap)}<small className={styles.sub}>{sizeWord(cap)}</small></>;})()}</td>
        <td data-label="Watch out" className={styles.watchCell}>{(()=>{const notes=rowNotes(row,change);return notes.length?<RiskCell notes={notes} seed={index}/>:row.facts?.risk?<span className={styles.sub}>No warnings found</span>:"—";})()}</td>
        <td data-label="Regular close">{price(row.regularClose)}</td>
        <td data-label="5-day trend"><MarketsTrend symbol={row.symbol} points={row.sparkline}/></td></tr>;})}</tbody></table></div>;})()}
  {data&&<footer className={styles.footer}><span>{data.matches.toLocaleString()} stocks · Page {data.page} of {data.pages}</span><nav className={styles.pagination}>{data.page>1&&<Link className="control" prefetch={false} href={link({page:String(data.page-1)})}>Previous</Link>}{data.page<data.pages&&<Link className="control" prefetch={false} href={link({page:String(data.page+1)})}>Next</Link>}</nav></footer>}
 </section>;
}
