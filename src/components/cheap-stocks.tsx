"use client";

import Link from "next/link";
import {useId,useState} from "react";
import {CompanyLogo} from "./company-logo";
import {WatchlistButton} from "./watchlist-button";
import styles from "./cheap-stocks.module.css";
import {cheapNote,type CheapFile} from "../lib/market/cheap-stocks";

const day=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const pct=(n:number|null)=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+Math.abs(n).toFixed(1)+"%";
const pageSize=15;

export function cheapStockPage<T>(rows:readonly T[],requestedIndex:number){
 const pageCount=Math.max(1,Math.ceil(rows.length/pageSize));
 const index=Math.min(pageCount-1,Math.max(0,Number.isFinite(requestedIndex)?Math.trunc(requestedIndex):0));
 const start=index*pageSize, end=Math.min(rows.length,start+pageSize);
 return {index,pageCount,start,end,rows:rows.slice(start,end)};
}

function CheapStocksTable({file}:{file:CheapFile}){
 const [index,setIndex]=useState(0);
 const tableId=useId();
 const page=cheapStockPage(file.rows,index);
 return <>
  <div id={tableId} className={`d-scroll ${styles.scroll}`} tabIndex={0} role="region" aria-label="Stocks $5 and under table"><table className={`d-table ${styles.table}`}>
   <thead><tr><th scope="col">Stock</th><th scope="col" data-align="right">Last close</th><th scope="col" data-align="right">Last day</th><th scope="col" data-align="right" title="How far the last close is above the lowest price of the past year">Above 1-year low</th><th scope="col"><span className="sr-only">Watchlist</span></th><th scope="col" className={styles.pinned}>Below 1-year high</th></tr></thead>
   <tbody>{page.rows.map(r=><tr key={r.symbol}>
    <th scope="row"><div className={styles.identity}><Link className="d-name" href={"/stocks/"+encodeURIComponent(r.symbol)} prefetch={false}><CompanyLogo symbol={r.symbol} size={30}/><b>{r.symbol}</b></Link>{r.nearLow&&<span className={styles.badge}>Near its 1-year low</span>}</div></th>
    <td data-align="right">${r.price.toFixed(2)}</td>
    <td data-align="right" className={r.change1d && Number.isFinite(r.change1d) ? (r.change1d>0?"d-up":"d-down") : undefined}>{pct(r.change1d)}</td>
    <td data-align="right">{pct(r.fromLow*100)}</td>
    <td><WatchlistButton symbol={r.symbol} icon/></td>
    <td className={styles.pinned}>{pct(r.fromHigh*100)}</td>
   </tr>)}</tbody></table></div>
  {page.pageCount>1&&<nav className={styles.pagination} aria-label="Stocks $5 and under pages">
   <button type="button" className="d-btn" aria-controls={tableId} disabled={page.index===0} onClick={()=>setIndex(page.index-1)}>Previous</button>
   <span role="status" aria-atomic="true">Page {page.index+1} of {page.pageCount} · {page.start+1}–{page.end} of {file.rows.length} stocks</span>
   <button type="button" className="d-btn" aria-controls={tableId} disabled={page.index===page.pageCount-1} onClick={()=>setIndex(page.index+1)}>Next</button>
  </nav>}
 </>;
}

/** Cheap, liquid stocks, nearest their 1-year low first. A research list, not a buy signal. */
export function CheapStocks({file}:{file:CheapFile|null}){
 return <section className={`d-block ${styles.section}`} aria-label="Stocks $5 and under">
  <h2 className="d-h2">Stocks $5 and under</h2>
  <p className="d-note">{cheapNote}</p>
  {file&&file.rows.length?<CheapStocksTable key={JSON.stringify([file.session,file.generatedAt,file.rows.length])} file={file}/>
   :<p className="watch-empty">{file?"No stock passes the checks today.":"The list is being prepared. It is built after each trading day."}</p>}
  {file&&<p className="d-note">Close of {day(file.session)}. {file.rows.length} matched from {file.evaluated.toLocaleString("en-US")} liquid US stocks checked.</p>}
 </section>;
}
