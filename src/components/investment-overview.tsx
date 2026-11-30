"use client";
import Link from "next/link";
import {useState,type ReactNode} from "react";
import {CompanyLogo} from "./company-logo";
import {useActualInvestment} from "./use-actual-investment";
import {useCurrency} from "./currency";
import {WorkspaceChart} from "./workspace-chart";
import {valueInvestment} from "../lib/investment-valuation";
import {sizeInvestmentTiles} from "../lib/studio/overview-layout";
import type {AlpacaQuote} from "../lib/market/alpaca";
import type {ChartPoint} from "../lib/studio/workspace-evidence";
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
type HistoryPeriod = "1d" | "1w" | "1m" | "3m" | "all";
const nyDay=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});
/** Same current share quantities at two observed market dates, not a
 * reconstructed historical portfolio or performance-return series. */
export function currentHoldingsChart(holdings:ActualInvestment["holdings"],quotes:Record<string,AlpacaQuote>):ChartPoint[]{
  const valuation=valueInvestment(holdings,quotes);
  if(!holdings.length || valuation.total===null || valuation.dailyChange===null) return [];
  const latest:number[]=[],prior:number[]=[];
  for(const row of holdings){
    const symbol=typeof row.ticker==="string"?row.ticker.trim().toUpperCase():"";
    const q=Object.hasOwn(quotes,symbol)?quotes[symbol]:undefined;
    const t=Date.parse(q?.asOf??""),p=Date.parse(q?.previousCloseAsOf??"");
    if(!Number.isFinite(t)||!Number.isFinite(p)||p>=t)return [];
    latest.push(t);prior.push(p);
  }
  if(new Set(latest.map(t=>nyDay.format(t))).size!==1||new Set(prior.map(t=>nyDay.format(t))).size!==1||Math.max(...prior)>=Math.min(...latest))return [];
  return [{date:new Date(Math.max(...prior)).toISOString(),value:valuation.total-valuation.dailyChange},{date:new Date(Math.max(...latest)).toISOString(),value:valuation.total}];
}
export function investmentDisplaySeries(history:ChartPoint[],comparison:ChartPoint[],period:HistoryPeriod):{kind:"recorded"|"estimate"|"unavailable";points:ChartPoint[]}{
  const days={"1d":1,"1w":7,"1m":30,"3m":90,"all":Infinity};
  const latest=history.at(-1);
  const points=period==="all"?history:history.filter(p=>latest&&Date.parse(p.date)>=Date.parse(latest.date)-days[period]*86400000);
  if(period==="1d"&&comparison.length>=2)return {kind:"estimate",points:comparison};
  if(points.length>=2)return {kind:"recorded",points};
  if(comparison.length>=2)return {kind:"estimate",points:comparison};
  return {kind:"unavailable",points};
}
function PriceComparison({prior,current,format}:{prior:number;current:number;format:(v:number)=>string}){
  const max=Math.max(prior,current,1);
  return <figure className="min-w-0" aria-label="Current holdings value comparison">
    <svg viewBox="0 0 700 212" className="studio-chart" role="img" aria-label={"Current holdings estimated value at previous closes "+format(prior)+" versus latest available trades "+format(current)}>
      <line x1="15" y1="180" x2="685" y2="180" className="studio-chart-grid"/>
      {[prior,current].map((n,i)=><g key={i}><rect x={i?435:105} y={180-136*n/max} width="160" height={136*n/max} rx="6" fill={i&&current<prior?"var(--terracotta)":"var(--accent)"} opacity={i?1:.5}/><text x={i?515:185} y={28} textAnchor="middle" fill="currentColor" fontSize="16">{format(n)}</text><text x={i?515:185} y={201} textAnchor="middle" fill="currentColor" fontSize="14">{i?"Latest available trades":"Previous closes"}</text></g>)}
    </svg>
  </figure>;
}
export function InvestmentOverview({paper}:{paper?:ReactNode}={}){
  const {data,message,quotes,priceTime,priceMessage,refresh}=useActualInvestment();
  const {format,currency,rate}=useCurrency();
  const [period,setPeriod]=useState<HistoryPeriod>("all");
  const valuation=data?valueInvestment(data.holdings,quotes):null;
  const money=(v:number|null)=>v===null?"Unavailable":format(v);
  const native=data?.overview.reporting_currency==="USD"?"USD":"KES";
  const recorded=data?[...data.history,{retrieved_at_utc:data.overview.retrieved_at_utc,portfolio_value:data.overview.portfolio_value,currency:data.overview.reporting_currency}]:[];
  const history=investmentHistory(recorded,native);
  const comparison=currentHoldingsChart(data?.holdings??[],quotes);
  const series=investmentDisplaySeries(history,comparison,period);
  const historyMoney=(v:number)=>new Intl.NumberFormat("en-KE",{style:"currency",currency:native}).format(v);
  const canCompare=Boolean(data?.holdings.length)&&valuation?.total!=null&&valuation.dailyChange!==null;
  const prior=canCompare?valuation!.total!-valuation!.dailyChange!:null;
  const holdings=data?.holdings??[];
  const tiles=holdings.map((row,i)=>{
    const p=valuation?.positions[i];
    const change=p&&p.value!==null&&p.prior!==null&&p.prior>0?(p.value/p.prior-1)*100:null;
    return {row,change:change!==null&&Number.isFinite(change)?change:null,value:p?.value??null,asOf:p?.asOf??null,index:i};
  });
  const max=Math.max(1,...tiles.map(t=>Math.abs(t.change??0)));
  return <div className={styles.investmentGrid}>
    <section className={`${styles.panel} ${styles.investmentHeatmap}`} aria-label="My investment heatmap">
      <div className={heat.mapHeading}><h2>My investment heatmap</h2><Link href="/my-investment">All holdings →</Link></div>
      <p className={heat.mapLegend}>Actual holdings · Size: absolute daily move · Color: gain/loss · {holdings.length} positions</p>
      {tiles.length?<div className={styles.investmentTiles}>{sizeInvestmentTiles(tiles).map(({tile:{row,change,value,asOf,index},size})=>{
        const symbol=String(row.ticker??"").trim().toUpperCase();
        return <Link key={String(row.holding_key??index)} href={"/stocks/"+encodeURIComponent(symbol)} className={heat.mapTile} data-size={size} data-tone={change===null||change===0?"neutral":change>0?"positive":"negative"} style={{backgroundColor:`color-mix(in srgb, var(--heat-color) ${change===null?8:Math.round(25+50*Math.abs(change)/max)}%, var(--panel))`}} title={asOf?"Alpaca IEX · "+asOf+" · Daily price return · Size reflects absolute daily percentage movement":"Independent quote unavailable"}>
          <div className={heat.tileHeading}><strong>{symbol}</strong><CompanyLogo symbol={symbol} size={28}/></div>
          <span className={heat.mapName}>{String(row.company??symbol)}</span><span className={heat.mapChange}>{pct(change)}</span><small>{money(value)}</small>
        </Link>;
      })}</div>:<p className={styles.empty} role="status">{data?"No actual holdings.":message||"Private portfolio unavailable."}</p>}
      <p className={styles.provenance}>Alpaca IEX · {valuation?.covered??0}/{holdings.length} prices covered · Last request: {priceTime??"Unavailable"}</p>
    </section>
    <div className={styles.investmentStack}><section className={styles.panel} aria-label="My investment overview">
      <div className={heat.mapHeading}><h2>My investment overview</h2><button type="button" className={styles.refreshButton} onClick={refresh}>Refresh</button></div>
      <p className={styles.description}>Estimated current portfolio value · {currency}</p>
      <strong className={styles.investmentTotal}>{money(valuation?.total??null)}</strong>
      <p className={styles.description}>Daily change: {money(valuation?.dailyChange??null)} · {pct(valuation?.dailyReturn??null)}</p>
      <div className="studio-range flex flex-wrap gap-1" role="group" aria-label="Investment history period">{(["1d","1w","1m","3m","all"] as const).map(p=><button key={p} type="button" aria-pressed={p===period} className={p===period?"action":"control"} onClick={()=>setPeriod(p)}>{p.toUpperCase()}</button>)}</div>
      {series.kind==="recorded"?<WorkspaceChart points={series.points} label="Recorded actual portfolio values" format={historyMoney}/>:series.kind==="estimate"?<WorkspaceChart points={series.points} label="Current holdings estimated value at previous close and latest observed trades" format={format}/>:prior!==null&&valuation?.total!=null?<PriceComparison prior={prior} current={valuation.total} format={format}/>:<p className={styles.empty} role="status">Waiting for two valid recorded observations or complete previous-close and latest prices.</p>}
      <p className={styles.provenance}>{series.kind==="recorded"?"Historical chart: recorded Google Finance snapshots in "+native+". Purchases and sales can affect value.":series.kind==="estimate"||prior!==null?"Current holdings estimate · Alpaca IEX previous close and latest available trades, using today's share quantities. Not historical portfolio performance. "+(period!=="1d"?"Not enough recorded history for the selected period. ":""):"Recorded portfolio history unavailable or incomplete."} Last holdings sync: {String(data?.overview.retrieved_at_utc??"Unavailable")}. {priceMessage}{currency==="KES"&&!rate?" Exchange rate unavailable.":""}</p>
      <Link href="/my-investment" className={styles.more}>Open My Investment →</Link>
    </section>{paper}</div>
  </div>;
}
