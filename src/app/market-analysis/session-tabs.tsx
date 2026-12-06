import Link from "next/link";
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
 const sort=raw.sort==="volume"||raw.sort==="dollarVolume"?raw.sort:"change";
 const quick=typeof raw.quick==="string"?raw.quick:"";
 const showThin=raw.thin==="1",q=typeof raw.q==="string"?raw.q:"";
 function link(updates:Record<string,string>){
  const next={mode:phase,q,sort,quick,thin:showThin?"1":"0",page:"1",...updates};
  return base+"?"+new URLSearchParams(next);
 }
 const sortLink=(key:string,label:string)=><Link href={link({sort:key,quick:quick==="active"?"":quick})} prefetch={false}>{label}{sort===key?" ↓":""}</Link>;
 const now=new Date(),stale=data&&marketSessionState(now)===phase&&(data.session!==marketSessionTradingDate(now)||now.valueOf()-Date.parse(data.asOf)>45*60000);
 const definition=phase==="pre-market"?"Before the regular market opens (04:00–09:30 ET).":phase==="after-hours"?"After the regular close until 20:00 ET, including early-close days.":"Blue Ocean ATS overnight session (20:00–04:00 ET), assigned to the next trading date.";
 return <section className="panel studio-card" aria-label={phaseLabels[phase]+" listings"}>
  <div className="studio-card-title"><div><h2>{phaseLabels[phase]}</h2><p className="studio-meta">{phaseLabels[phase]} · {data?"as of "+time(data.asOf):"as of Unavailable"} · {phase==="overnight"?"BOATS":"SIP"} ≥15 min delayed{data&&" · Session "+data.session}</p></div></div>
  {stale&&<p role="status" className="muted">Stale snapshot · showing last successful observation.</p>}
  <p className="studio-meta">{data?data.source+" · "+data.symbolsWithTrades.toLocaleString()+" / "+data.total.toLocaleString()+" symbols with trades · "+(data.coverage*100).toFixed(1)+"% coverage · Retrieved "+time(data.retrievedAt):"Source: Alpaca "+(phase==="overnight"?"BOATS":"SIP")+" · No stored observation"}</p>
  <details className="studio-meta"><summary>ⓘ About this session</summary>{definition} Data is at least 15 minutes delayed. Thin trading can exaggerate moves. Change and gap compare with the last regular close. Dollar volume uses bar VWAP × volume. Exact last-trade timestamps are unavailable from aggregate bars.</details>
  <form action={base} className="flex flex-wrap gap-2"><input type="hidden" name="mode" value={phase}/><input type="hidden" name="sort" value={sort}/><input type="hidden" name="quick" value={quick}/><input type="hidden" name="thin" value={showThin?"1":"0"}/><label className="flex-1 min-w-0"><span className="sr-only">Search session</span><input className="control w-full" name="q" type="search" defaultValue={q} maxLength={80} placeholder="Ticker or company"/></label><button className="action">Search</button></form>
  <div className={styles.sessionTabs}><label className="studio-meta">Sort: </label>{sortLink("change","Change %")} {sortLink("volume","Volume")} {sortLink("dollarVolume","Dollar volume")}</div>
  <div className={styles.sessionTabs}>{[["gainers","Gainers"],["losers","Losers"],["active","Most active"]].map(([key,label])=><Link key={key} prefetch={false} aria-current={quick===key?"page":undefined} href={link({quick:quick===key?"":key,sort:key==="active"?"dollarVolume":"change"})}>{label}</Link>)}<Link role="switch" aria-checked={showThin} prefetch={false} href={link({thin:showThin?"0":"1"})}>Show thin trades: {showThin?"On":"Off"}</Link></div>
  {!data||data.status==="unavailable"?<p role="status">{data?.reason??"Unavailable"}</p>:!data.rows.length?<p role="status">No matching session trades.</p>:<div className={styles.extendedScroll}><table className={styles.table+" "+styles.extendedTable}><thead><tr><th>Symbol</th><th>Price</th><th>{sortLink("change","Change %")}</th><th>{sortLink("volume","Session volume")}</th><th>{sortLink("dollarVolume","Dollar volume")}</th><th>Trades</th><th>Last trade time (EAT)</th><th>Regular close</th></tr></thead><tbody>{data.rows.map(row=><tr key={row.symbol} className={thin(row)?styles.thin:undefined}><th scope="row"><Link className="radar-market-identity" prefetch={false} href={"/stocks/"+encodeURIComponent(row.symbol)}><CompanyLogo symbol={row.symbol} size={24}/><span><strong>{row.symbol}</strong><small>{row.name}</small></span></Link></th><td data-label="Price">{price(row.price)}</td><td data-label="Change %" data-move={row.change==null?undefined:row.change>0?"up":row.change<0?"down":undefined}>{row.change===null?"Unavailable":(row.change>0?"+":"")+row.change.toFixed(2)+"%"}</td><td data-label="Session volume">{compact.format(row.volume)}</td><td data-label="Dollar volume">${compact.format(row.dollarVolume)}</td><td data-label="Trades">{compact.format(row.trades)}</td><td data-label="Last trade time">Unavailable<small className="block muted">Bar: {time(row.lastBar)}</small></td><td data-label="Regular close">{price(row.regularClose)}</td></tr>)}</tbody></table></div>}
  {data&&<footer className={styles.footer}><span>{data.matches} matches · Page {data.page} of {data.pages}</span><nav className={styles.pagination}>{data.page>1&&<Link className="control" prefetch={false} href={link({page:String(data.page-1)})}>Previous</Link>}{data.page<data.pages&&<Link className="control" prefetch={false} href={link({page:String(data.page+1)})}>Next</Link>}</nav></footer>}
 </section>;
}
