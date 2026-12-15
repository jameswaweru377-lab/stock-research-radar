"use client";
import Link from "next/link";
import {useState,type ReactNode} from "react";
import {useActualInvestment} from "./use-actual-investment";
import {useCurrency} from "./currency";
import {WorkspaceChart} from "./workspace-chart";
import {PortfolioChartRanges, portfolioHistoryInRange, type PortfolioRange} from "./portfolio-overview-controls";
import {valueInvestment} from "../lib/investment-valuation";
import {sizeInvestmentTiles} from "../lib/studio/investment-tiles";
import type {AlpacaQuote} from "../lib/market/alpaca";
import type {ChartPoint} from "../lib/studio/workspace-evidence";
import type {ActualInvestment} from "../lib/actual-investment";
import styles from "./studio-dashboard.module.css";
import {formatSessionChange,snapshotCandleChange} from "../lib/market/display-session-change";
import heat from "./market-heatmap.module.css";
import layout from "./overview-layout.module.css";

const sessionClock = new Intl.DateTimeFormat("en-KE", {timeZone:"Africa/Nairobi",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const pct=(n:number|null)=>n===null?"—":(n>0?"+":"")+n.toFixed(2)+"%";
export function investmentHistory(history:ActualInvestment["history"],currency:string){
  const points=new Map<number,number>();
  for(const row of history){
    if(row.currency!==currency || typeof row.retrieved_at_utc!=="string" || row.portfolio_value===null || row.portfolio_value==="") continue;
    const time=Date.parse(row.retrieved_at_utc),value=Number(row.portfolio_value);
    if(Number.isFinite(time)&&Number.isFinite(value)&&value>=0) points.set(time,value);
  }
  return [...points].sort((a,b)=>a[0]-b[0]).map(([time,value])=>({date:new Date(time).toISOString(),value}));
}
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
export function investmentDisplaySeries(history:ChartPoint[],comparison:ChartPoint[],period:Exclude<PortfolioRange,"1d">):{kind:"recorded"|"estimate"|"unavailable";points:ChartPoint[]}{
  const points=portfolioHistoryInRange(history,period);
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
export function splitInvestmentTilesIntoRows<T>(tiles:readonly T[]):T[][]{
  return [tiles.filter((_,index)=>index%2===0),tiles.filter((_,index)=>index%2===1)].filter(row=>row.length>0);
}

export type OverviewSlots={paper?:ReactNode;market?:ReactNode;attention?:ReactNode;ranked?:ReactNode};
const sign=(n:number|null|undefined)=>n==null||n===0?"neutral":n>0?"positive":"negative";
export function InvestmentOverview({paper,market,attention,ranked}:OverviewSlots={}){
  const {data,message,quotes,priceTime,priceMessage,refresh,sessionReading}=useActualInvestment(true);
  const {format,currency,rate}=useCurrency();
  const [period,setPeriod]=useState<PortfolioRange>("1d");
  const valuation=data?valueInvestment(data.holdings,quotes):null;
  const money=(v:number|null)=>v===null?"—":format(v);
  const native=data?.overview.reporting_currency==="USD"?"USD":"KES";
  const recorded=data?[...data.history,{retrieved_at_utc:data.overview.retrieved_at_utc,portfolio_value:data.overview.portfolio_value,currency:data.overview.reporting_currency}]:[];
  const history=investmentHistory(recorded,native);
  const comparison=currentHoldingsChart(data?.holdings??[],quotes);
  const series=period==="1d"?null:investmentDisplaySeries(history,comparison,period);
  const savedClose = history.at(-1);
  const savedValueUsd = savedClose && (native === "USD" ? savedClose.value : rate ? savedClose.value / rate.rate : null);
  const sessionChange=sessionReading.latest?.change??null;
  const sessionLabel = sessionReading.isCurrentSession ? "Today’s US session" : "Last observed US session";
  const sessionTime=sessionReading.latest?.date;
  const oldestTradeTime=sessionReading.latest?.oldestTradeAt;
  const checkedTime=sessionTime?sessionClock.format(new Date(sessionTime))+" EAT":null;
  const historyMoney=(v:number)=>native==="USD" ? format(v) : currency==="KES"
    ? new Intl.NumberFormat("en-KE",{style:"currency",currency:"KES"}).format(v)
    : rate ? format(v/rate.rate) : "Unavailable";
  const canCompare=Boolean(data?.holdings.length)&&valuation?.total!=null&&valuation.dailyChange!==null;
  const prior=canCompare?valuation!.total!-valuation!.dailyChange!:null;
  const holdings=data?.holdings??[];
  const tiles=holdings.map((row,i)=>{
    const p=valuation?.positions[i];
    const candle=snapshotCandleChange(quotes[String(row.ticker??"").trim().toUpperCase()]);
    const change=candle?.percent??null;
    return {row,change:change!==null&&Number.isFinite(change)?change:null,value:p?.value??null,asOf:candle?.asOf??null,feed:candle?.feed,index:i};
  });
  const max=Math.max(1,...tiles.map(t=>Math.abs(t.change??0)));
  const sizedTiles=sizeInvestmentTiles(tiles);
  const tileRows=splitInvestmentTilesIntoRows(sizedTiles);
  const checking=!data&&message==="Checking private connection…";
  const trio=(holdingsCard:ReactNode)=><div className={layout.trio}>{holdingsCard}{attention}{ranked}</div>;
  if(!data&&!checking) return <div className={layout.stack} data-investment-empty data-reference-investment>
    <section className={`${layout.card} ${layout.banner}`} aria-label="My investment overview">
      <p><strong>Your real portfolio isn’t connected right now.</strong> <span className={layout.note}>Nothing is wrong with your account; the connection may be switched off or busy.</span></p>
      <button type="button" className="action" onClick={refresh}>Try again</button>
      <details className={styles.detailNotes}><summary>Details</summary><p className={styles.provenance}>{message}</p></details>
    </section>
    <div className={layout.kpis} data-single>{paper}</div>
    {market&&<div className={layout.main} data-single>{market}</div>}
    {trio(null)}
  </div>;
  const shownValue=valuation?.total ?? savedValueUsd ?? null;
  const valueLabel=valuation?.total != null ? sessionReading.open ? "Estimated current value" : "Latest quoted value" : savedClose ? "Last recorded value" : "Portfolio value";
  const returnPercent=sessionReading.latest?.returnPercent??null;
  return <div className={layout.stack} data-reference-investment>
    <div className="radar-reference-portfolio-grid">
      {paper}
    <section className={layout.card} aria-label="My investment overview">
    <div className={layout.head}><h2>Real portfolio</h2><Link href="/my-investment">View portfolio →</Link></div>
    <div className={layout.kpis}>
      <div className={`${layout.card} ${layout.kpi}`}><span>My investment</span><strong>{money(shownValue)}</strong><span>{valueLabel}</span></div>
      <div className={`${layout.card} ${layout.kpi}`}><span>{sessionReading.isCurrentSession?"Today":"Last session"}</span><strong data-tone={sign(sessionChange)}>{sessionChange!==null&&sessionChange>0?"+":""}{money(sessionChange)}</strong><span>{pct(returnPercent)}{checkedTime?" · "+checkedTime:savedClose?" · Recorded "+sessionClock.format(new Date(savedClose.date))+" EAT":""}</span></div>
      <div className={`${layout.card} ${layout.kpi}`}><span>Total return</span><strong data-tone={sign(valuation?.totalReturn)}>{pct(valuation?.totalReturn??null)}</strong><span>{valuation?.profitLoss==null?"Open holdings":(valuation.profitLoss>0?"+":"")+money(valuation.profitLoss)+" on what you paid"}</span></div>
    </div>
      <p className={styles.description}>Actual holdings · {currency} · {sessionLabel}</p>
      <div className="terminal-portfolio-chart">{period==="1d"?(sessionReading.points.length
        ? <WorkspaceChart points={sessionReading.points} label={"Observed investment value · " + sessionLabel} intraday={sessionReading.isCurrentSession} format={format}/>
        : savedClose
          ? <WorkspaceChart points={portfolioHistoryInRange(history, "1d")} label="Last recorded actual portfolio values" format={historyMoney}/>
          : comparison.length >= 2
            ? <WorkspaceChart points={comparison} label="Current holdings estimated value at previous close and latest observed trades" format={format}/>
            : <WorkspaceChart points={[]} label="Actual portfolio value" emptyMessage={message || "No complete portfolio observation available for this session."}/>)
        :series?.kind==="recorded"?<WorkspaceChart points={series.points} label="Recorded actual portfolio values" format={historyMoney}/>:series?.kind==="estimate"?<WorkspaceChart points={series.points} label="Current holdings estimated value at previous close and latest observed trades" format={format}/>:prior!==null&&valuation?.total!=null?<PriceComparison prior={prior} current={valuation.total} format={format}/>:<WorkspaceChart points={series?.points ?? []} label="Actual portfolio value" format={historyMoney} emptyMessage={message || "No portfolio observations in this range."}/> }</div>
      <PortfolioChartRanges label="Investment history period" range={period} onChange={setPeriod}/>
      <div><details className={styles.detailNotes}><summary>Portfolio information & data source</summary><p className={styles.provenance}>Total return and profit / loss are estimates for open holdings, based on their recorded purchase costs.</p>
      <p className={styles.provenance}>Alpaca IEX · {sessionReading.open?"Quotes checked every minute while visible.":"Automatic checks pause outside the US session."} {checkedTime?"Last complete session observation: "+checkedTime+". ":""}{oldestTradeTime?"Oldest trade used: "+sessionClock.format(new Date(oldestTradeTime))+" EAT. ":""}Session change compares the same share quantities with the prior close.</p>
      {series&&<p className={styles.provenance}>{series.kind==="recorded"?"Historical chart: recorded Google Finance snapshots in "+native+". Purchases and sales can affect value.":series.kind==="estimate"||prior!==null?"Not enough recorded history for the selected period. Showing a current-holdings comparison using Alpaca IEX prices.":"Recorded portfolio history unavailable or incomplete."}</p>}
      <p className={styles.provenance}>Last holdings sync: {String(data?.overview.retrieved_at_utc??"Unavailable")}. {priceMessage}{currency==="KES"&&!rate?" Exchange rate unavailable.":""}</p>
      {valuation?.total == null && savedClose && savedValueUsd == null && <p className={styles.description}>Recorded value · {historyMoney(savedClose.value)}</p>}
      </details></div><div className="terminal-portfolio-footer"><Link href="/my-investment" className={styles.more}>Open My Investment →</Link></div>
    </section>
    </div>
    {market}
    {trio(<section className={layout.card} aria-label="My investment heatmap">
      <div className={layout.head}><h2>My holdings <small className={layout.note}>({sessionReading.isCurrentSession ? "Regular session" : "Last observation"})</small></h2><Link href="/my-investment">All holdings →</Link></div>

      {tiles.length?<div className={heat.investmentTreemapGrid}>{tileRows.map((row,rowIndex)=><div className={heat.investmentTreemapRow} key={rowIndex}>{row.map(({tile:{row,change,asOf,feed,index},weight})=>{
        const symbol=String(row.ticker??"").trim().toUpperCase();
        return <Link key={String(row.holding_key??index)} href={"/stocks/"+encodeURIComponent(symbol)} className={heat.mapTile} data-tone={change===null||change===0?"neutral":change>0?"positive":"negative"} style={{flexGrow:weight,flexBasis:0,backgroundColor:"color-mix(in srgb, var(--heat-color) "+(change===null?8:Math.round(25+50*Math.abs(change)/max))+"%, var(--panel))"}} title={asOf?(feed==="IEX"?"IEX":"15-min delayed SIP")+" · "+asOf+" · Daily price return · Tile width reflects daily percentage movement":"Independent quote unavailable"}>
          <div className={heat.tileHeading}><strong>{symbol}</strong></div>
          <span className={heat.mapChange}>{formatSessionChange(change)}</span>
        </Link>;
      })}</div>)}</div>:<p className={styles.empty} role="status">{data?"No actual holdings.":message||"Private portfolio unavailable."}</p>}
      <p className={styles.provenance}>Alpaca IEX · {valuation?.covered??0}/{holdings.length} prices covered · Last request: {priceTime ? sessionClock.format(new Date(priceTime)) + " EAT" : "Unavailable"}</p>
    </section>)}
</div>;
}
