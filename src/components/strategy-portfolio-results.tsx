"use client";

import { useState } from "react";
import type { WalkForwardMetric } from "../lib/market/cross-stock-walk-forward";
import type { PortfolioSettings } from "../lib/market/strategy-portfolio";

const dollars = new Intl.NumberFormat("en-US", { style:"currency", currency:"USD" });
const usd = (value:number|null) => value===null ? "N/A" : dollars.format(value);
const percent = (value:number|null) => value===null ? "N/A" : value.toFixed(2)+"%";
const ratio = (value:number|null) => value===null ? "N/A" : value.toFixed(2);

const assumptions = [
 ["startingCapital","Starting capital (USD)"], ["positionPct","Max position (%)"], ["maxPositions","Max open positions"],
 ["maxExposurePct","Max portfolio exposure (%)"], ["maxSectorPct","Max sector exposure (%)"], ["stopPct","Stop (%)"],
 ["targetPct","Target (%)"], ["halfSpreadBps","Half spread (bps per side)"], ["slippageBps","Slippage (bps per side)"],
 ["commissionBps","Commission (bps per side)"],
] as const;

export function PortfolioAssumptions({settings,sectors,onChange,onSectorsChange}:{
 settings:PortfolioSettings;
 sectors:string;
 onChange:(settings:PortfolioSettings)=>void;
 onSectorsChange:(text:string)=>void;
}) {
 return <details className="rounded-lg border p-3" style={{borderColor:"var(--line)"}}>
  <summary className="cursor-pointer font-semibold">Portfolio simulation settings</summary>
  <p className="muted mt-2 text-xs">The simulation uses long signals, fractional shares and next-open entries. Limits apply when entering positions. Symbols without a supplied sector share the unclassified allocation cap.</p>
  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
   {assumptions.map(([key,label])=><label key={key} className="text-sm">{label}
    <input className="control mt-1 w-full" type="number" step={key==="maxPositions"?"1":"any"} value={Number.isNaN(settings[key])?"":settings[key]} onChange={event=>onChange({...settings,[key]:event.target.valueAsNumber})}/>
   </label>)}
  </div>
  <label className="mt-3 block text-sm">Sector assignments
   <textarea className="control mt-1 w-full" value={sectors} onChange={event=>onSectorsChange(event.target.value)} aria-describedby="strategy-sector-format"/>
  </label>
  <p id="strategy-sector-format" className="muted text-xs">Enter one assignment per line, such as AAPL=Technology. Assignments apply to the full historical period.</p>
 </details>;
}

export function StrategyPortfolioResults({metrics}:{metrics:WalkForwardMetric[]}) {
 const [strategy,setStrategy]=useState("EMA + RSI trend");
 const selected=metrics.find(metric=>metric.strategy===strategy)?.portfolio;
 if(!selected)return null;

 const equity=selected.equityCurve;
 const values=equity.map(point=>point.equity);
 const min=Math.min(...values),max=Math.max(...values);
 const chartPoints=equity.map((point,index)=>
  (8+index*624/Math.max(1,equity.length-1)).toFixed(2)+","+(152-(point.equity-min)*144/(max-min||1)).toFixed(2)
 ).join(" ");
 return <details className="rounded-lg border p-3" style={{borderColor:"var(--line)"}}>
  <summary className="cursor-pointer font-semibold">Portfolio simulation</summary>
  <p className="muted my-2 text-xs">One shared cash pool per strategy. Daily bars drive stop and target fills. If both levels are reached on one bar, the stop fills first. A gap through a stop fills at the open before costs. Same-day entries compete for capital in ticker order. Risk ratios use daily returns and a 0% risk-free rate.</p>
  <div className="overflow-x-auto"><table aria-label="Portfolio strategy comparison" className="w-full min-w-[980px] text-left text-xs">
   <thead><tr className="muted border-b" style={{borderColor:"var(--line)"}}>{["Strategy","Final equity","CAGR","Max drawdown","Sharpe","Sortino","Profit factor","Expectancy","Win rate","Average win","Average loss","Trades","Exposure","Time in market"].map(label=><th scope="col" key={label} className="py-2 pr-3">{label}</th>)}</tr></thead>
   <tbody>{metrics.map(metric=>{
    const result=metric.portfolio;
    if(!result)return null;
    const cells=[usd(result.finalEquity),percent(result.cagrPct),percent(result.maxDrawdownPct),ratio(result.sharpe),ratio(result.sortino),ratio(result.profitFactor),usd(result.expectancy),percent(result.winRatePct),usd(result.averageWin),usd(result.averageLoss),result.trades.length,percent(result.exposurePct),percent(result.timeInMarketPct)];
    return <tr key={metric.strategy} className="border-b" style={{borderColor:"var(--line)"}}><th scope="row" className="py-2 pr-3">{metric.strategy}</th>{cells.map((value,index)=><td key={index} className="py-2 pr-3 tabular-nums">{value}</td>)}</tr>;
   })}</tbody>
  </table></div>
  <label className="radar-chart-select mt-3"><span className="mr-2 text-xs">Portfolio detail</span><select aria-label="Portfolio strategy" value={strategy} onChange={event=>setStrategy(event.target.value)}>{metrics.map(metric=><option key={metric.strategy}>{metric.strategy}</option>)}</select></label>
  {equity.length>0&&<figure className="my-3">
   <svg viewBox="0 0 640 160" role="img" aria-label={strategy+" equity curve from "+equity[0].date+" to "+equity.at(-1)?.date} className="max-h-56 w-full">
    <polyline points={chartPoints} fill="none" stroke="var(--action)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
   </svg>
   <figcaption className="muted text-xs">{equity[0].date} to {equity.at(-1)?.date} · Range {usd(min)} to {usd(max)} · Ending cash {usd(selected.cash)}</figcaption>
  </figure>}
  <div className="grid gap-2 lg:grid-cols-3">
   <details><summary className="cursor-pointer text-sm">Monthly P/L</summary><div className="max-h-72 overflow-auto"><table aria-label="Monthly portfolio profit and loss" className="w-full text-left text-xs">
    <thead><tr><th scope="col">Month</th><th scope="col">P/L</th></tr></thead>
    <tbody>{selected.monthlyPnl.map(row=><tr key={row.month}><th scope="row">{row.month}</th><td>{usd(row.pnl)}</td></tr>)}</tbody>
   </table></div></details>
   <details><summary className="cursor-pointer text-sm">Daily equity and P/L</summary><div className="max-h-72 overflow-auto"><table aria-label="Daily portfolio profit and loss" className="w-full text-left text-xs">
    <thead><tr><th scope="col">Date</th><th scope="col">Equity</th><th scope="col">P/L</th></tr></thead>
    <tbody>{equity.map(point=><tr key={point.date}><th scope="row">{point.date}</th><td>{usd(point.equity)}</td><td>{usd(point.pnl)}</td></tr>)}</tbody>
   </table></div></details>
   <details><summary className="cursor-pointer text-sm">Simulated trades</summary><div className="max-h-72 overflow-auto"><table aria-label="Simulated portfolio trades" className="w-full min-w-[420px] text-left text-xs">
    <thead><tr><th scope="col">Symbol</th><th scope="col">Entry date</th><th scope="col">Exit date</th><th scope="col">Exit rule</th><th scope="col">P/L</th></tr></thead>
    <tbody>{selected.trades.map(trade=><tr key={trade.symbol+trade.entryAt}><th scope="row">{trade.symbol}</th><td>{trade.entryAt.slice(0,10)}</td><td>{trade.exitAt.slice(0,10)}</td><td>{trade.reason}</td><td>{usd(trade.netPnl)}</td></tr>)}</tbody>
   </table></div></details>
  </div>
 </details>;
}
