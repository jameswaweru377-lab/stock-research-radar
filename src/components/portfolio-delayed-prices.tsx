"use client";
import {useEffect,useState} from "react";
import {usePortfolioCurrency} from "./portfolio-currency";
import {canRefreshPortfolioQuotes,exactHoldingTicker,holdingQuoteSymbols,isCurrentPortfolioMark,portfolioQuoteRefreshMs,type DelayedPortfolioMark} from "@/lib/portfolio-delayed";
import type {Holding} from "@/lib/personal-holdings";
import styles from "./portfolio-delayed-prices.module.css";

export type PortfolioDelayedReading={key:string;now:number;phase:"waiting"|"closed"|"unavailable"|"ok";marks:Record<string,DelayedPortfolioMark>;recognized:string[]};
const initial:PortfolioDelayedReading={key:"",now:0,phase:"waiting",marks:{},recognized:[]};
const markClock=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",timeZoneName:"short"});
const candidateLabel = (s:string) => exactHoldingTicker(s) !== null;

export function usePortfolioDelayedReading(rows:readonly Holding[]) {
  const key=holdingQuoteSymbols(rows.map(r=>r.label)).join(",");
  const [reading,setReading]=useState(initial);
  useEffect(()=>{
    if (!key) return;
    const controller=new AbortController();
    let inProgress=false, next=0;
    async function tick() {
      if (controller.signal.aborted || document.visibilityState!=="visible") return;
      const now=Date.now();
      if (!canRefreshPortfolioQuotes(now)) {
        setReading({key,now,phase:"closed",marks:{},recognized:[]});
        return;
      }
      if (inProgress || now<next) return;
      next=now+portfolioQuoteRefreshMs;
      inProgress=true;
      try {
        const res=await fetch("/api/market/portfolio-delayed",{
          method:"POST",cache:"no-store",signal:controller.signal,
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({symbols:key.split(",")}),
        });
        if (!res.ok) {
          next=now+3*portfolioQuoteRefreshMs;
          throw new Error("Delayed quotes unavailable");
        }
        const result=await res.json() as Pick<PortfolioDelayedReading,"marks"|"recognized"> & {status:string};
        if (controller.signal.aborted) return;
        if (result.status==="closed") {setReading({key,now,phase:"closed",marks:{},recognized:[]});return;}
        if (result.status!=="ok" || !Array.isArray(result.recognized) || !result.marks) throw new Error("Delayed quotes unavailable");
        setReading({key,now:Date.now(),phase:"ok",marks:result.marks,recognized:result.recognized});
      } catch {
        if (!controller.signal.aborted) setReading({key,now:Date.now(),phase:"unavailable",marks:{},recognized:[]});
      } finally {inProgress=false;}
    }
    void tick();
    const timer=window.setInterval(tick,portfolioQuoteRefreshMs);
    document.addEventListener("visibilitychange",tick);
    return ()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",tick);};
  },[key]);

  return {result:reading.key===key ? reading : initial,key};
}
export function PortfolioDelayedPrices({rows,reading}: {rows:readonly Holding[]; reading:ReturnType<typeof usePortfolioDelayedReading>}) {
  const {money,currency}=usePortfolioCurrency();
  const {result,key}=reading;
  const included = new Set(key.split(",").filter(Boolean));
  const marked=rows.map(row=>{
    const found=result.marks[row.label];
    const mark=found && isCurrentPortfolioMark(found,result.now) ? found : null;
    const shares=row.shares===null ? null : Number(row.shares);
    return {row,mark,value:mark && shares!==null && Number.isFinite(shares) ? shares*mark.price : null};
  });
  const values=marked.filter(x=>x.value!==null);
  const subtotal=values.reduce((sum,r)=>sum+(r.value??0),0);
  return <section className={"d-block " + styles.card} aria-labelledby="delayed-portfolio-title">
    <h2 id="delayed-portfolio-title" className="d-h2">Delayed market prices</h2>
    <p className="d-note">Alpaca SIP is 15 minutes delayed. Checks once a minute while this tab is visible during the delayed regular session. Snapshot values and app changes never get overwritten.</p>
    {!key ? <p className="d-note">No exact ticker labels to check.</p>
      : result.phase==="closed" ? <p className="d-note">Delayed regular session is closed. Your dated snapshot is unchanged.</p>
      : result.phase==="unavailable" ? <p className="d-note">Delayed prices unavailable. The dated holdings below are unchanged.</p>
      : result.phase==="waiting" ? <p className="d-note">Waiting for a delayed price update.</p>
      : <>
        {values.length>0 && <p><strong>{money(subtotal*100)}</strong> <span className="d-note">estimated marked value · {values.length}/{rows.length} positions · uses the saved share counts</span></p>}
        <div className={styles.scroll} tabIndex={0} role="region" aria-label="Delayed holding prices">
          <table className={styles.table}>
            <thead><tr><th scope="col">Holding</th><th scope="col">{currency} per share</th><th scope="col">Position est.</th><th scope="col">Trade time</th></tr></thead>
            <tbody>{marked.map(({row,mark,value})=><tr key={row.account+"|"+row.label}>
              <th scope="row">{row.label}<small>{row.account}</small></th>
              <td>{mark?money(mark.price*100):!candidateLabel(row.label)?"Ticker not identified":!included.has(row.label)?"Outside the 30-symbol limit":!result.recognized.includes(row.label)?"Ticker not verified":"Price unavailable"}</td>
              <td>{value===null?"—":money(value*100)}</td>
              <td>{mark?<time dateTime={mark.asOf}>{markClock.format(Date.parse(mark.asOf))}</time>:"—"}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
    <p className="d-note">Only ticker symbols from the listing directory are sent to Alpaca. The position estimates use your browser’s share counts; approximate or missing counts may leave the total incomplete.</p>
  </section>;
}
