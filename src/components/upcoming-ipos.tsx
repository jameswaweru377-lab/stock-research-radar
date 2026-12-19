"use client";
import {useEffect,useState} from "react";
import {ipoItems,withSecIpos,type IpoItem} from "../lib/market/ipo-list";
import type {SecIpo} from "../lib/sec/ipo-filings";
import type {FinnhubEvidence} from "../lib/studio/finnhub-evidence";
import styles from "./upcoming-ipos.module.css";

const money=(n:number|null)=>n==null?null:n>=1e9?"$"+(n/1e9).toFixed(1)+"B":"$"+(n/1e6).toFixed(0)+"M";
const part=(iso:string,o:Intl.DateTimeFormatOptions)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{...o,timeZone:"UTC"});
function Rows({items}:{items:IpoItem[]}){
 return <ul className={styles.list}>{items.map(i=><li key={i.id} className={styles.row}>
  <div className={styles.date}><b>{part(i.date,{day:"numeric"})}</b><span>{part(i.date,{month:"short"})}</span></div>
  <div className={styles.who}><b title={i.name}>{i.secUrl?<a href={i.secUrl} target="_blank" rel="noopener noreferrer">{i.name}</a>:i.name}</b><small>{i.symbol} · {i.exchange}</small>
   <div className={styles.chips}><span className={styles.chip} data-kind={i.status==="priced"?"priced":undefined}>{i.status[0].toUpperCase()+i.status.slice(1)}</span>{i.spac&&<span className={styles.chip} data-kind="spac" title="A blank-check company: it raises money first and buys a business later">SPAC</span>}</div></div>
  <div className={styles.figures}><b>{i.price?"$"+i.price:i.secUrl&&i.status==="priced"?"Price in SEC filing":"Price not set"}</b><small>{money(i.raise)?"Raises about "+money(i.raise):"Size not shown"}</small></div>
 </li>)}</ul>;
}
/** New US listings from the Finnhub IPO calendar. Information only, not a recommendation. */
export function UpcomingIpos(){
 const [items,setItems]=useState<IpoItem[]|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  // AAPL is only a placeholder: the IPO calendar is market-wide and the route needs a symbol.
  const finnhub=fetch("/api/account/research/finnhub-evidence?symbol=AAPL&group=ipos",{credentials:"same-origin"}).then(r=>r.ok?r.json():Promise.reject()).then(j=>{
   const ev=(j.evidence as FinnhubEvidence[]|undefined)?.[0];
   return ev&&["ok","partial"].includes(ev.status)?ipoItems(ev.rows,new Date().toISOString().slice(0,10)):null;
  }).catch(()=>null);
  const sec=fetch("/api/account/research/sec-ipos",{credentials:"same-origin"}).then(r=>r.ok?r.json():null).then(j=>Array.isArray(j?.rows)?j.rows as SecIpo[]:null).catch(()=>null);
  Promise.all([finnhub,sec]).then(([f,s])=>f||s?setItems(withSecIpos(f??[],s??[])):setFailed(true));
 },[]);
 const next=items?.filter(i=>i.upcoming)??[],recent=items?.filter(i=>!i.upcoming)??[];
 return <section className="d-block" data-soft aria-label="Upcoming IPOs">
  <h2 className="d-h2">Upcoming IPOs</h2>
  <p className="d-note">New US listings, 2 weeks ahead and 2 weeks back, from Finnhub and SEC final prospectuses. Dates can move or be cancelled. Something to research, not a signal to buy.</p>
  {failed?<p className="d-note">The IPO list is not available right now.</p>
  :!items?<p className="d-note">Loading…</p>
  :<>
   <p className={styles.sub}>Coming up</p>
   {next.length?<Rows items={next}/>:<p className="d-note">Nothing scheduled in the next 2 weeks yet.</p>}
   {recent.length>0&&<><p className={styles.sub}>Last 2 weeks</p><Rows items={recent}/></>}
  </>}
 </section>;
}
