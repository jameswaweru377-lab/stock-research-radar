"use client";
import Link from "next/link";
import {useState} from "react";
import {CompanyLogo} from "./company-logo";
import {useActualInvestment} from "./use-actual-investment";
import {useCurrency} from "./currency";
import {WorkspaceChart} from "./workspace-chart";
import {valueInvestment} from "../lib/investment-valuation";
import type {ActualInvestment} from "../lib/actual-investment";
import styles from "./studio-dashboard.module.css";
import heat from "./market-heatmap.module.css";

const pct=(n:number|null)=>n===null?"Unavailable":(n>0?"+":"")+n.toFixed(2)+"%";
export function investmentHistory(history:ActualInvestment["history"],currency:string){
  const points=new Map<number,number>();
  for(const row of history){
    if(row.currency!==currency || typeof row.retrieved_at_utc!=="string" || row.portfolio_value===null || row.portfolio_value==="") continue;
    const time=Date.parse(row.retrieved_at_utc),value=Number(row.portfolio_value);
    if(Number.isFinite(time)&&Number.isFinite(value)&&value>=0) points.set(time,value);
  }
  return [...points].sort((a,b)=>a[0]-b[0]).map(([time,value])=>({date:new Date(time).toISOString(),value}));
}
export function InvestmentOverview(){
  const {data,message,quotes,priceTime,priceMessage,refresh}=useActualInvestment();
  const {format,currency,rate}=useCurrency();
  const [period,setPeriod]=useState<"1d"|"1w"|"1m"|"3m"|"all">("all");
  const valuation=data?valueInvestment(data.holdings,quotes):null;
  const money=(v:number|null)=>v===null?"Unavailable":format(v);
  const native=data?.overview.reporting_currency==="USD"?"USD":"KES";
  const history=investmentHistory(data?.history??[],native);
  const days={"1d":1,"1w":7,"1m":30,"3m":90,"all":Infinity};
  const latest=history.at(-1);
  const points=period==="all"?history:history.filter(p=>latest&&Date.parse(p.date)>=Date.parse(latest.date)-days[period]*86400000);
  const historyMoney=(v:number)=>new Intl.NumberFormat("en-KE",{style:"currency",currency:native}).format(v);
  const holdings=data?.holdings??[];
  const tiles=holdings.map((row,i)=>{
    const p=valuation?.positions[i];
    const change=p&&p.value!==null&&p.prior!==null&&p.prior>0?(p.value/p.prior-1)*100:null;
    return {row,index:i,change:change!==null&&Number.isFinite(change)?change:null,value:p?.value??null,asOf:p?.asOf??null};
  });
  const displayedTiles=[...tiles].sort((a,b)=>(b.change??-Infinity)-(a.change??-Infinity));
  const gains=[...new Set(displayedTiles.flatMap(({change})=>change!==null&&change>0?[change]:[]))];
  const sizes=new Map(gains.map((gain,rank)=>[gain,3-Math.floor(3*rank/gains.length)]));
  const max=Math.max(1,...tiles.map(t=>Math.abs(t.change??0)));
  return <div className={styles.upperGrid}>
    <section className={styles.panel} aria-label="My investment heatmap">
      <div className={heat.mapHeading}><h2>My investment heatmap</h2><Link href="/my-investment">All holdings →</Link></div>
      <p className={heat.mapLegend}>{holdings.length} holdings · Daily price change · Larger gains get wider tiles</p>
      {tiles.length?<div className={styles.investmentTiles}>{displayedTiles.map(({row,index,change,value,asOf})=>{
        const symbol=String(row.ticker??"").trim().toUpperCase();
        return <Link key={String(row.holding_key??index)} href={"/stocks/"+encodeURIComponent(symbol)} className={`${heat.mapTile} ${styles.investmentTile}`} data-size={sizes.get(change??0)??1} data-tone={change===null||change===0?"neutral":change>0?"positive":"negative"} style={{backgroundColor:`color-mix(in srgb, var(--heat-color) ${change===null?8:Math.round(25+50*Math.abs(change)/max)}%, var(--panel))`}} title={asOf?"Alpaca IEX · "+asOf:"Independent quote unavailable"}>
          <div className={heat.tileHeading}><strong>{symbol}</strong><CompanyLogo symbol={symbol} size={20}/></div>
          <span className={heat.mapName}>{String(row.company??symbol)}</span><span className={heat.mapChange}>{pct(change)}</span><small>{money(value)}</small>
        </Link>;
      })}</div>:<p className={styles.empty} role="status">{data?"No actual holdings.":message||"Private portfolio unavailable."}</p>}
      <p className={styles.provenance}>Alpaca IEX · {valuation?.covered??0}/{holdings.length} prices covered · Last request: {priceTime??"Unavailable"}</p>
    </section>
    <section className={styles.panel} aria-label="My investment overview">
      <div className={heat.mapHeading}><h2>My investment overview</h2><button type="button" className={styles.refreshButton} onClick={refresh}>Refresh</button></div>
      <p className={styles.description}>Estimated current portfolio value · {currency}</p>
      <strong className={styles.investmentTotal}>{money(valuation?.total??null)}</strong>
      <p className={styles.description}>Daily change: {money(valuation?.dailyChange??null)} · {pct(valuation?.dailyReturn??null)}</p>
      <div className="studio-range flex flex-wrap gap-1" role="group" aria-label="Investment history period">{(["1d","1w","1m","3m","all"] as const).map(p=><button key={p} type="button" aria-pressed={p===period} className={p===period?"action":"control"} onClick={()=>setPeriod(p)}>{p.toUpperCase()}</button>)}</div>
      <WorkspaceChart points={points} label="Recorded actual portfolio values" format={historyMoney}/>
      <p className={styles.provenance}>Historical chart: recorded Google Finance snapshots in {native}, not an investment-return series. Purchases and sales can affect value. Last holdings sync: {String(data?.overview.retrieved_at_utc??"Unavailable")}. {priceMessage}{currency==="KES"&&!rate?" Exchange rate unavailable.":""}</p>
      <Link href="/my-investment" className={styles.more}>Open My Investment →</Link>
    </section>
  </div>;
}
