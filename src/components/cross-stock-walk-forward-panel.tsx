"use client";
import {useMemo,useState} from "react";
import {PortfolioAssumptions,StrategyPortfolioResults} from "./strategy-portfolio-results";
import {defaultPortfolioSettings,validPortfolioSettings} from "../lib/market/strategy-portfolio";
import {runCrossStockWalkForward,type CrossStockWalkForwardReport} from "../lib/market/cross-stock-walk-forward";
import {regimeAxes,type RegimeAxis} from "../lib/market/walk-forward-regimes";
import type {BacktestStrategy} from "../lib/market/chart-backtest";
import type {BacktestHorizon} from "@/lib/market/chart-backtest";
const DEFAULT_SYMBOLS="AAPL, MSFT, NVDA, AMZN, META, JPM, XOM, COST, WMT, CAT, GE, AVGO, TSM, PLTR, COIN, HOOD, SOFI, RKLB, IONQ, MARA, RIVN, CCL, SMCI, LCID";
const pct=(value:number|null)=>value===null?"N/A":(value>=0?"+":"")+value.toFixed(2)+"%";
export function CrossStockWalkForwardPanel({symbols:start=DEFAULT_SYMBOLS}:{symbols?:string}){
 const [symbolsText,setSymbolsText]=useState(start);
 const [horizon,setHorizon]=useState<BacktestHorizon>(5);
 const [regimeAxis,setRegimeAxis]=useState<RegimeAxis>("Trend");
 const [portfolio,setPortfolio]=useState(defaultPortfolioSettings);
 const [sectorText,setSectorText]=useState("");
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState<string|null>(null);
 const [report,setReport]=useState<CrossStockWalkForwardReport|null>(null);
 const [asOf,setAsOf]=useState<string|null>(null);
 const symbols=useMemo(()=>[...new Set(symbolsText.split(/[\s,;]+/).map(s=>s.trim().toUpperCase()).filter(Boolean))],[symbolsText]);
 async function run(){
  if(symbols.length<3||symbols.length>25){setError("Enter between 3 and 25 unique tickers.");return;}
  if(symbols.some(s=>!/^[A-Z][A-Z0-9.-]{0,14}$/.test(s))){setError("One or more ticker symbols are invalid.");return;}
  if(!validPortfolioSettings(portfolio)){setError("Enter valid portfolio settings. Capital must be $100 to $100 million, percentage limits must be above 0 and at most 100, open positions must be 1 to 25, and costs must be 0 to 100 bps.");return;}
  const assignments=sectorText.split("\n").map(line=>line.trim()).filter(Boolean);
  const sectors:Record<string,string>=Object.create(null);
  for(const assignment of assignments){
   const match=assignment.match(/^([A-Z][A-Z0-9.-]{0,14})\s*=\s*([^=]{1,60})$/i);
   if(!match){setError("Use SYMBOL=Sector for each sector assignment.");return;}
   sectors[match[1].toUpperCase()]=match[2].trim().toLocaleLowerCase();
  }
  setLoading(true);setError(null);setReport(null);
  try{
   const response=await fetch("/api/market/cross-stock-history",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbols})});
   const payload=await response.json();
   if(!response.ok||payload.status!=="ok")throw new Error(typeof payload.reason==="string"?payload.reason:"Historical market data could not be loaded.");
   if(!payload.asOf||payload.source!=="Alpaca IEX"||payload.adjustment!=="split")throw new Error("Unverified daily feed or retrieval date.");
   const next=runCrossStockWalkForward(payload.barsBySymbol,{asOf:payload.asOf,source:payload.source,adjustment:payload.adjustment,marketProxy:payload.marketProxy,portfolio:{...portfolio,sectors}});
   setReport(next);setAsOf(typeof payload.asOf==="string"?payload.asOf:null);
   if(payload.bounded)setError("The provider pagination limit was reached. Some symbols may have incomplete five-year histories. Repeat with a smaller ticker set for complete coverage.");
  }catch(e){setError(e instanceof Error?e.message:"Cross-stock validation failed.");}
  finally{setLoading(false);}
 }
 const metrics=report?.metrics.filter(metric=>metric.horizon===horizon)??[];
 const confluence=metrics.find(metric=>metric.strategy==="Combined confluence");
 return <section className="panel p-5 space-y-4" aria-label="Cross-stock walk-forward validation">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><p className="eyebrow">Cross-stock evidence</p><h2 className="text-xl font-semibold">Walk-forward strategy validation</h2><p className="muted mt-1 text-sm">Test the same fixed strategy rules across multiple stocks and five sequential, non-overlapping test folds.</p></div>
   <span className="badge">Research only</span>
  </div>
  <div className="grid gap-3 md:grid-cols-[1fr_auto]">
   <label className="block text-sm font-medium">Ticker universe
    <textarea className="control mt-2 min-h-24 w-full resize-y" value={symbolsText} onChange={e=>setSymbolsText(e.target.value)} aria-describedby="cross-stock-help"/>
    <span id="cross-stock-help" className="muted mt-1 block text-xs">{symbols.length} unique symbols. Enter 3 to 25 comma-separated US tickers. The default sample includes large, mid and higher-volatility names.</span>
   </label>
   <div className="flex flex-col justify-end gap-2">
    <button type="button" className="action min-h-11 px-5" onClick={()=>void run()} disabled={loading}>{loading?"Loading daily history…":"Run cross-stock test"}</button>
    <span className="muted text-xs">5 years · Daily · Alpaca IEX</span>
   </div>
  </div>
  <PortfolioAssumptions settings={portfolio} sectors={sectorText} onChange={setPortfolio} onSectorsChange={setSectorText}/>
  {error&&<p role="alert" className="rounded-lg border p-3 text-sm" style={{borderColor:"var(--line)"}}>{error}</p>}
  {report&&report.status==="insufficient-data"&&<p role="status" className="muted text-sm">{report.message}</p>}
  {report&&report.status==="ok"&&<>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
    {[["Symbols tested",report.symbolsTested+" / "+report.symbolsRequested],["Folds","5"],["Indicator warm-up","First 50%"],["Test windows","5 × 10%"],["Minimum daily bars",String(report.barsPerSymbol)]].map(([label,value])=><div key={label} className="rounded-lg p-3" style={{background:"var(--surface)"}}><p className="muted text-xs">{label}</p><p className="mt-1 text-lg font-semibold tabular-nums">{value}</p></div>)}
   </div>
   <p className="muted text-xs">Shared overlapping date range across included symbols: {report.firstBar?new Date(report.firstBar).toLocaleDateString():"N/A"} to {report.lastBar?new Date(report.lastBar).toLocaleDateString():"N/A"}.{metrics[0]?.lastSignalAt?" Last signal this holding period can use: "+new Date(metrics[0].lastSignalAt).toLocaleDateString()+", exiting "+new Date(metrics[0].lastExitAt!).toLocaleDateString()+".":""}</p>
   <div className="flex flex-wrap items-center justify-between gap-3">
    <div><h3 className="font-semibold">Out-of-sample results</h3><p className="muted text-xs">Returns v2 use entry capital. Older short results used cover prices and require original inputs to verify. Matched long uses the same symbol and dates. SPY supplies regime labels only. Signals only use information available at each historical close. No thresholds are fitted to test folds.</p></div>
    <label className="radar-chart-select"><span className="mr-2 text-xs">Holding period</span><select aria-label="Cross-stock holding period" value={horizon} onChange={e=>setHorizon(Number(e.target.value) as BacktestHorizon)}><option value={5}>5 trading days</option><option value={15}>15 trading days</option><option value={30}>30 trading days</option></select></label>
   </div>
   <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-xs">
    <thead><tr className="muted border-b" style={{borderColor:"var(--line)"}}>{["Strategy","Trades","Win rate","Expectancy","Profit factor","Max drawdown","Positive folds","Positive symbols","Matched long"].map(label=><th key={label} className="py-2 pr-3">{label==="Max drawdown"?"Worst symbol DD":label}</th>)}</tr></thead>
    <tbody>{metrics.map(metric=><tr key={metric.strategy} className="border-b" style={{borderColor:"var(--line)"}}>
     <td className="py-3 pr-3 font-medium">{metric.strategy}</td>
     <td className="py-3 pr-3 tabular-nums">{metric.trades}{metric.lowSample?" · low sample":""}</td>
     <td className="py-3 pr-3 tabular-nums">{pct(metric.winRatePct)}</td>
     <td className="py-3 pr-3 tabular-nums">{pct(metric.expectancyPct)}</td>
     <td className="py-3 pr-3 tabular-nums">{metric.profitFactor===null?"N/A":metric.profitFactor.toFixed(2)}</td>
     <td className="py-3 pr-3 tabular-nums">{pct(metric.maxDrawdownPct)}</td>
     <td className="py-3 pr-3 tabular-nums">{metric.positiveFolds}/5</td>
     <td className="py-3 pr-3 tabular-nums">{metric.positiveSymbols}/{metric.symbolsWithTrades}</td>
     <td className="py-3 tabular-nums">{pct(metric.matchedBuyHoldAveragePct)}</td>
    </tr>)}</tbody>
   </table></div>
   <p className="muted text-xs">{metrics[0]?.opportunities} complete symbol windows · {metrics[0]?.skippedGaps} skipped for missing sessions. {metrics.some(m=>!m.portfolio)?"Portfolio unavailable for incomplete marks or insufficient windows.":""} Daily bars cannot establish borrow or intraday execution order.</p>
   <StrategyPortfolioResults metrics={metrics}/>
   {metrics.some(metric=>metric.regimeBreakdown)&&<details className="rounded-lg border p-3" style={{borderColor:"var(--line)"}}>
    <summary className="cursor-pointer text-sm font-semibold">Results by market regime</summary>
    <p className="muted mt-2 text-xs">Regimes use split-adjusted SPY daily data through the signal date. High volatility includes crisis conditions. Low volatility requires annualized 20-session volatility below 15% and ATR below 1.5% of price. High and low volume mean at least 125% or at most 80% of the previous 20-session average.</p>
    <label className="radar-chart-select"><span className="mr-2 text-xs">Group by</span><select aria-label="Market regime measure" value={regimeAxis} onChange={e=>setRegimeAxis(e.target.value as RegimeAxis)}>{Object.keys(regimeAxes).map(axis=><option key={axis}>{axis}</option>)}</select></label>
    <div className="mt-3 overflow-x-auto"><table aria-label="Strategy results by market regime" className="w-full min-w-[660px] text-left text-xs">
     <thead><tr className="muted border-b" style={{borderColor:"var(--line)"}}>{["Strategy","Regime","Trades","Average trade","Excess vs matched long"].map(label=><th scope="col" key={label} className="py-2 pr-3">{label}</th>)}</tr></thead>
     <tbody>{metrics.flatMap(metric=>metric.regimeBreakdown?.[regimeAxis].map(row=><tr key={metric.strategy+row.label} className="border-b" style={{borderColor:"var(--line)"}}>
      <th scope="row" className="py-2 pr-3 font-medium">{metric.strategy}</th><td className="py-2 pr-3">{row.label}</td><td className="py-2 pr-3 tabular-nums">{row.trades}</td><td className="py-2 pr-3 tabular-nums">{pct(row.averageReturnPct)}</td><td className="py-2 tabular-nums">{row.matchedExcessPct===null?"N/A":row.matchedExcessPct.toFixed(2)+" pp"}</td>
     </tr>)??[])}</tbody>
    </table></div>
   </details>}
   {confluence&&<details className="rounded-lg border p-3" style={{borderColor:"var(--line)"}}>
    <summary className="cursor-pointer text-sm font-semibold">What drove the combined strategy?</summary>
    <p className="muted mt-2 text-xs">The combined rule uses a weighted chart score. Compare its simulated trades by agreement with the three standalone rules at the signal close, relative volume and direction. Groups can overlap. Excess return uses a long position in the same stock over the same dates. These groups describe the sample. They cannot establish what would happen if a rule were added or removed.</p>
    <div className="mt-3 overflow-x-auto"><table aria-label="Combined strategy trade breakdown" className="w-full min-w-[540px] text-left text-xs">
     <thead><tr className="muted border-b" style={{borderColor:"var(--line)"}}>
      {["Signal group","Trades","Average trade","Excess vs matched long"].map(label=><th scope="col" key={label} className="py-2 pr-3">{label}</th>)}
     </tr></thead>
     <tbody>{confluence.confluenceBreakdown.map(row=><tr key={row.label} className="border-b" style={{borderColor:"var(--line)"}}>
      <th scope="row" className="py-2 pr-3 font-medium">{row.label}</th>
      <td className="py-2 pr-3 tabular-nums">{row.trades}</td>
      <td className="py-2 pr-3 tabular-nums">{pct(row.averageReturnPct)}</td>
      <td className="py-2 tabular-nums">{row.matchedExcessPct===null?"N/A":row.matchedExcessPct.toFixed(2)+" pp"}</td>
     </tr>)}</tbody>
    </table></div>
   </details>}
   <div className="space-y-3">
    <div><h4 className="text-sm font-semibold">All stocks, all strategies</h4><p className="muted text-xs">Compare each strategy across the same {report.symbolsRequested} requested stocks. Compounded returns track sequential trades per stock.</p></div>
    {(["Candlestick patterns","SMC structure","EMA + RSI trend","Combined confluence"] as BacktestStrategy[]).map((strategy,index)=>{
     const metric=metrics.find(m=>m.strategy===strategy);
     if(!metric)return null;
     const rows=[...metric.symbolBreakdown].sort((a,b)=>(b.totalReturnPct??-Infinity)-(a.totalReturnPct??-Infinity));
     return <details key={strategy} className="rounded-lg border p-3" style={{borderColor:"var(--line)"}} open={index===0}>
      <summary className="cursor-pointer text-sm font-semibold">{strategy} <span className="muted text-xs font-normal">· {metric.positiveSymbols}/{metric.symbolsWithTrades} profitable symbols · {metric.trades} trades</span></summary>
      <div className="mt-3 overflow-x-auto"><table aria-label={strategy+" per-symbol results"} className="w-full min-w-[590px] text-left text-xs">
       <thead><tr className="muted border-b" style={{borderColor:"var(--line)"}}>{["Symbol","Trades","Win rate","Average trade","Compounded return"].map(label=><th scope="col" key={label} className="py-2 pr-3">{label}</th>)}</tr></thead>
       <tbody>{rows.map(s=><tr key={s.symbol} className="border-b" style={{borderColor:"var(--line)"}}>
        <th scope="row" className="py-2 pr-3 font-medium">{s.symbol}</th><td className="py-2 pr-3 tabular-nums">{s.trades}</td><td className="py-2 pr-3 tabular-nums">{pct(s.winRatePct)}</td><td className="py-2 pr-3 tabular-nums">{pct(s.averageReturnPct)}</td><td className="py-2 tabular-nums">{pct(s.totalReturnPct)}</td>
       </tr>)}{report.symbolsSkipped.map(s=><tr key={s.symbol} className="border-b" style={{borderColor:"var(--line)"}}>
        <th scope="row" className="py-2 pr-3 font-medium">{s.symbol}</th><td colSpan={4} className="muted py-2">Excluded · {s.reason}</td>
       </tr>)}</tbody>
      </table></div>
     </details>;
    })}
   </div>
   <p className="muted text-xs">Data retrieved {asOf?new Date(asOf).toLocaleString():""}. Source: Alpaca IEX split-adjusted daily bars. Execution friction: {report.costBpsPerSide} bps per side. Fewer than 100 trades or 10 active symbols is marked low-sample. Results are not adjusted for delisted-stock survivorship bias, sector weighting, market impact, short borrow, corporate actions beyond split adjustment or real execution queue position. A positive fold or symbol count is descriptive, not proof of future profitability.</p>
   {report.symbolsSkipped.length>0&&<details className="rounded-lg border p-3" style={{borderColor:"var(--line)"}}><summary className="cursor-pointer text-sm font-medium">Symbols excluded ({report.symbolsSkipped.length})</summary><ul className="mt-2 space-y-1 text-xs muted">{report.symbolsSkipped.map(s=><li key={s.symbol}>{s.symbol}: {s.reason}</li>)}</ul></details>}
  </>}
 </section>;
}
