"use client";

import {TerminalDropdown} from "./terminal-dropdown";
import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { cryptoPairs, cryptoOverviewHref, cryptoIntervals, longCryptoInterval, cryptoObservationStatus, isFreshCryptoStreamObservation, liveCryptoBars, selectLatestCryptoQuote, type CryptoPair, type CryptoInterval, type CryptoReading } from "../lib/market/crypto-market";
import {useFormingMinute} from "./use-forming-minute";
import {useCryptoStream} from "./use-crypto-stream";
import { requestedLayout } from "../lib/market/chart-layouts";
import { RadarPriceChart } from "./radar-price-chart";
import { ChartAnalysisControls, ChartAnalysisPanel, defaultChartAnalysisFeatures, type ChartAnalysisFeature } from "./chart-analysis-panel";
import { MarketSymbolRow } from "./market-symbol-row";
import { CompanyLogo } from "./company-logo";
import {CalmPrice} from "./calm-price";
import {useCalmFields} from "./use-calm-fields";
import { chartGroups, chartIntervalLabel } from "../lib/market/chart-intervals";
import { ChartResearchPanel,visibleWatchSymbols,type ChartPanel } from "./chart-research-panel";
import { useDisplayQuoteReading } from "./use-display-quotes";
import { useWatchlist } from "../lib/use-watchlist";
import { completed24h, CryptoOverview } from "./crypto-symbol-overview";
import { displayPrice,movement,signedValue,compactNumber } from "./symbol-research";
import { CryptoRiskTest } from "./crypto-risk-test";
import type { ChartRange } from "../lib/market/chart-tools";
import type { ChartTrade, ChartBar } from "../lib/market/chart-intervals";

const price = (n: number | null | undefined) => n == null ? "Unavailable" : n.toLocaleString("en-US", {style:"currency",currency:"USD",minimumFractionDigits:n<10?4:2,maximumFractionDigits:n<10?6:2});
const time = (t: string) => new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date(t))+" EAT";
const signed = (n: number | null) => n === null ? "Unavailable" : (n>0?"+":"")+n.toFixed(2)+"%";
const volume = (v: number) => v.toLocaleString("en-US",{maximumFractionDigits:8});
const intervalLabel = (v: CryptoInterval) => v==="1T"?"1 tick":v==="1d"?"1D":v;
type FetchState = {key:string; reading:CryptoReading|null; error:string|null};
export function CryptoMarketWorkspace({chartSymbol,overviewSymbol}: {chartSymbol?:CryptoPair;overviewSymbol?:CryptoPair} = {}) {
  const chartMode=chartSymbol!==undefined;
  const symbolMode=chartMode||overviewSymbol!==undefined;
  const symbol=chartSymbol??overviewSymbol??"BTC/USD";
  const [panel,setPanel]=useState<ChartPanel|null>(null),[panelWidth,setPanelWidth]=useState(300),[watchPage,setWatchPage]=useState(0);
  const watchlist=useWatchlist();
  const {quotes:displayQuotes,status:watchQuoteStatus}=useDisplayQuoteReading(chartMode&&panel==="watchlist"?visibleWatchSymbols(symbol,watchlist,watchPage):[]);
  useEffect(()=>{if(!chartMode)return;const frame=requestAnimationFrame(()=>{try{const w=Number(localStorage.getItem("radar.chart.panel.width"));if(w>=260&&w<=480)setPanelWidth(w);}catch{}});return()=>cancelAnimationFrame(frame);},[chartMode]);
  const resizePanel=(w:number)=>{setPanelWidth(w);try{localStorage.setItem("radar.chart.panel.width",String(w));}catch{}};
  const [preset,setPreset]=useState<ChartRange|null>(null);
  const [enabledAnalysis,setEnabledAnalysis]=useState<ChartAnalysisFeature[]>([...defaultChartAnalysisFeatures]);
  const toggleAnalysisFeature=(feature:ChartAnalysisFeature)=>setEnabledAnalysis(old=>old.includes(feature)?old.filter(item=>item!==feature):[...old,feature]);
  const [interval,setIntervalValue] = useState<CryptoInterval>(overviewSymbol?"1h":"1m");
  useEffect(()=>{const frame=requestAnimationFrame(()=>{const saved=requestedLayout(symbol);if(saved&&chartMode){setPreset(saved.view.preset);setIntervalValue(saved.view.interval as CryptoInterval);window.history.replaceState(window.history.state,"",location.pathname);}});return()=>cancelAnimationFrame(frame);},[symbol,chartMode]);
  const [state,setState] = useState<FetchState|null>(null);
  const [revision,setRevision] = useState(0);
  const [sort,setSort] = useState<"default"|"gainers"|"losers">("default");
  const [now,setNow] = useState(()=>Date.now());
  const stream=useCryptoStream(symbol,chartMode);
  const [sampled,setSampled]=useState<{symbol:CryptoPair;trades:ChartTrade[]} | null>(null);
  const [validationHistory,setValidationHistory]=useState<{symbol:CryptoPair;bars:ChartBar[];asOf:string;bounded:boolean}|null>(null);
  const [historyLoading,setHistoryLoading]=useState(false);
  const [historyError,setHistoryError]=useState<string|null>(null);
  const streamReady=stream.connection==="ready";
  const requestKey=(symbolMode?"chart":"quotes")+":"+symbol+":"+interval+":"+revision;
  useEffect(()=>{
    const clock=window.setInterval(()=>setNow(Date.now()),1000);
    return ()=>window.clearInterval(clock);
  },[]);
  useEffect(()=>{
    let disposed=false, pending=false, timer:ReturnType<typeof setTimeout>|undefined, controller:AbortController|undefined;
    function schedule(delay:number) {
      if(!disposed&&document.visibilityState==="visible")timer=setTimeout(()=>void load(),delay);
    }
    async function load() {
      if(disposed||pending||document.visibilityState!=="visible")return;
      pending=true;
      controller=new AbortController();
      let delay=chartMode?(longCryptoInterval(interval)?60000:streamReady?15000:3000):overviewSymbol?60000:10000;
      try{
        const response=await fetch("/api/crypto/market?"+new URLSearchParams(symbolMode?{symbol,interval}:{view:"quotes"}),{credentials:"same-origin",cache:"no-store",signal:controller.signal});
        const data=await response.json() as CryptoReading & {reason?:string};
        if(disposed||controller.signal.aborted)return;
        if(data.rateLimited||response.status===429)delay=60000;
        const reading=Array.isArray(data.quotes)&&data.chart&&Array.isArray(data.chart.bars)?data:null;
        const error=reading?null:typeof data.reason==="string"?data.reason:"Crypto market data unavailable.";
        setState(old=>{
          const previous=old?.key===requestKey?old.reading:null;
          if(chartMode&&previous?.chart.bars.length&&!reading?.chart.bars.length){
            return {key:requestKey,reading:{...previous,...reading,quotes:reading?.quotes.length?reading.quotes:previous.quotes,chart:previous.chart,rateLimited:reading?.rateLimited??response.status===429},error:reading?.chart.error??error};
          }
          return {key:requestKey,reading,error};
        });
        const trade=reading?.quotes.find(q=>q.symbol===symbol)?.trade;
        if(chartMode&&trade)setSampled(old=>{
          const list=old?.symbol===symbol?old.trades:[];
          if(list.some(t=>t.t===trade.asOf&&t.p===trade.price&&t.s===trade.size))return old;
          return {symbol,trades:[...list,{t:trade.asOf,p:trade.price,s:trade.size}].slice(-2000)};
        });
        setNow(Date.now());
      }catch{
        if(!disposed&&!controller.signal.aborted)setState(old=>({key:requestKey,reading:old?.key===requestKey?old.reading:null,error:"Unable to connect to the crypto market feed."}));
      }finally{pending=false;schedule(delay);}
    }
    function visibility() {
      if(timer)clearTimeout(timer);
      if(document.visibilityState==="visible")void load();
    }
    document.addEventListener("visibilitychange",visibility);
    void load();
    return ()=>{disposed=true;if(timer)clearTimeout(timer);controller?.abort();document.removeEventListener("visibilitychange",visibility);};
  },[requestKey,symbol,interval,chartMode,symbolMode,overviewSymbol,streamReady]);
  const active=state?.key===requestKey?state:null;
  const reading=active?.reading??null;
  const quoteMap=new Map((reading?.quotes??[]).map(q=>[q.symbol,q]));
  const stale=(t:string)=>cryptoObservationStatus(t,now)==="stale";
  const pairs=[...cryptoPairs].sort((a,b)=>{
    if(sort==="default")return 0;
    const qa=quoteMap.get(a.symbol),qb=quoteMap.get(b.symbol);
    const ca=qa&&!stale(qa.asOf)?qa.changePercent:null, cb=qb&&!stale(qb.asOf)?qb.changePercent:null;
    return ca===null?(cb===null?0:1):cb===null?-1:sort==="gainers"?cb-ca:ca-cb;
  });
  const selected=quoteMap.get(symbol);
  const quoteData=selectLatestCryptoQuote(stream.quote,selected??null);
  
  const quoteFresh=quoteData!==null&&cryptoObservationStatus(quoteData.asOf,now)==="current";
  const quoteStreamActive=quoteData?.source==="stream"&&streamReady&&isFreshCryptoStreamObservation(Date.parse(quoteData.asOf),now,5000);
  const quoteStatus: "LIVE"|"SNAPSHOT"|"STALE"|"LAST"=quoteFresh?(quoteStreamActive?"LIVE":quoteData.source==="stream"?"LAST":"SNAPSHOT"):"STALE";
  const quoteSpread=quoteData?quoteData.ask-quoteData.bid:null;
  const quoteMidpoint=quoteData?(quoteData.bid/2+quoteData.ask/2):null;
  const quotePanel=quoteData&&quoteSpread!==null&&quoteMidpoint!==null?{bid:price(quoteData.bid),ask:price(quoteData.ask),spread:price(quoteSpread)+" ("+(quoteSpread/quoteMidpoint*100).toFixed(3)+"%)",updatedAt:time(quoteData.asOf),source:quoteData.source==="stream"?"Alpaca US crypto WebSocket":"Alpaca US crypto snapshot",status:quoteStatus}:null;
  const observed=useMemo(()=>[...(sampled?.symbol===symbol?sampled.trades:[]),...stream.trades],[sampled,symbol,stream.trades]);
  const observedQuotes=stream.quotes;
  const lastTrade=useMemo(()=>[...(reading?.chart.trades??[]),...observed].sort((a,b)=>a.t.localeCompare(b.t)).at(-1),[reading,observed]);
  const recentTrade=lastTrade&&(!selected?.trade||lastTrade.t>=selected.trade.asOf)?{price:lastTrade.p,asOf:lastTrade.t}:selected?.trade;
  const chartNow=Math.max(now,lastTrade?Date.parse(lastTrade.t):0);
  const bars=useMemo(()=>liveCryptoBars(interval,reading?.chart.bars??[],reading?.chart.trades??[],observed,chartNow,reading?.chart.through,reading?.chart.quotes??[],observedQuotes),[interval,reading,observed,chartNow,observedQuotes]);
  const liveTrade=streamReady&&isFreshCryptoStreamObservation(stream.latestTradeAt,now);
  const liveQuote=streamReady&&stream.quote!==null&&isFreshCryptoStreamObservation(Date.parse(stream.quote.t),now);
  const liveRecent=liveTrade||liveQuote;
  const forming=useFormingMinute(symbol+":1m",chartMode&&interval==="1m"&&liveRecent,bars.at(-1),stream.quote?{bid:stream.quote.bp,ask:stream.quote.ap,asOf:stream.quote.t}:null,lastTrade?{price:lastTrade.p,asOf:lastTrade.t}:null,now);
  const chartPriceNow=forming?.bar.close??(interval==="1m"&&chartMode?bars.at(-1)?.close:quoteMidpoint);
  const streamLabel=liveRecent?"LIVE · Alpaca US crypto stream":streamReady?"Connected · waiting for fresh observations":stream.connection==="paused"?"Stream paused":stream.connection==="fallback"?"Feed stale · Reconnecting… (REST fallback)": "Connecting to live stream";
  const quoteChange=chartPriceNow!=null&&selected?.previousClose?100*(chartPriceNow/selected.previousClose-1):null;
  const fast=interval.endsWith("s")||interval==="1T";
  async function loadValidationHistory(){
    if(!chartMode||interval!=="1m"||historyLoading)return;
    setHistoryLoading(true);setHistoryError(null);
    try{
      const response=await fetch("/api/crypto/history?"+new URLSearchParams({symbol}),{credentials:"same-origin",cache:"no-store"});
      const data=await response.json() as {status?:string;reason?:string;history?:ChartBar[];asOf?:string;bounded?:boolean};
      if(!response.ok||data.status!=="ok"||!Array.isArray(data.history))throw new Error(data.reason??"Could not load historical one-minute candles.");
      setValidationHistory({symbol,bars:data.history,asOf:data.asOf??new Date().toISOString(),bounded:Boolean(data.bounded)});
    }catch(error){setHistoryError(error instanceof Error?error.message:"Historical validation data is unavailable.");}
    finally{setHistoryLoading(false);}
  }
  const intervalControls=<div className="radar-chart-intervals"><TerminalDropdown showChevron={false} label="Chart interval" value={interval} options={cryptoIntervals.map(v=>({value:v,label:chartIntervalLabel(v),group:chartGroups.find(group=>(group.items as readonly string[]).includes(v))?.label}))} onChange={v=>{setPreset(null);setIntervalValue(v as CryptoInterval);}}>{intervalLabel(interval)}</TerminalDropdown></div>;
  const ranges=<div className="radar-chart-range-deck" role="group" aria-label="Historical time range">{(["1D","5D","1M","3M","6M","YTD","1Y","5Y","All"] as ChartRange[]).map(value=><button key={value} aria-pressed={preset===value} onClick={()=>{setPreset(value);setIntervalValue(value==="1D"?"15m":value==="5D"?"1h":value==="1M"?"4h":value==="5Y"?"1w":value==="All"?"1mo":"1d");}}>{value}</button>)}</div>;
  const footer=<>{quotePanel&&<span>Bid {quotePanel.bid} · Ask {quotePanel.ask} · {quotePanel.updatedAt}</span>}{fast&&<span>{interval==="1T"?"Trade-based ticks (executed trades only)":"Quote-based (no trades inferred)"} · Indicators hidden below 1m.</span>}<span role="status">{active?.error??reading?.chart.error??(!active?"Loading chart…":bars.at(-1)?("Last candle "+time(bars.at(-1)!.timestamp)):"Chart unavailable")}{reading?.chart.bounded?" · Showing a bounded recent window.":""}</span><span role="status">{stream.reason&&stream.connection==="fallback"?stream.reason+" · ":""}{liveRecent?"Streaming observations as they arrive.":streamReady?"Connected, but waiting for recent trades or quotes.":stream.connection==="paused"?"Updates pause while hidden.":"REST fallback refreshes about every 3 seconds while visible."}{recentTrade&&" · Last trade "+Math.max(0,Math.floor((now-Date.parse(recentTrade.asOf))/1000))+"s ago"}</span><span className="radar-chart-footer-source">Alpaca US crypto · {reading?"Retrieved "+time(reading.retrievedAt):"Awaiting observations"}</span><details className="radar-source-disclosure"><summary>Data coverage</summary><p>{interval.endsWith("s")?"Second-level OHLC uses observed Alpaca bid/ask midpoint updates. Volume remains actual executed trade size. Empty quote intervals are omitted, and no prices are interpolated.":"1-tick bars use actual executed trades. Completed provider bars may include quote midpoints. The forming candle uses observed trades and its volume may be incomplete until historical data refreshes."} Available crypto history only. Crypto trades 24/7, separate from stocks. Prices are not consolidated across crypto exchanges. Research only; no orders are placed.</p></details></>;
const stableDetails=useCalmFields({price:chartPriceNow??undefined,change:quoteChange,bid:quoteFresh?quotePanel?.bid:undefined,ask:quoteFresh?quotePanel?.ask:undefined,spread:quoteFresh?quotePanel?.spread:undefined,volume:quoteFresh?selected?.utcDay?.volume:undefined,low:quoteFresh?selected?.utcDay?.low:undefined,high:quoteFresh?selected?.utcDay?.high:undefined});
const details=<><div className="radar-widget-symbol"><CompanyLogo symbol={symbol} size={24}/><strong>{symbol}</strong><span title={forming?"Provisional "+forming.kind:quotePanel?quotePanel.source+" · "+quotePanel.status+" · "+quotePanel.updatedAt:"Quote unavailable"} aria-label="Quote provenance">ⓘ</span></div><div className="radar-widget-price"><strong><CalmPrice price={stableDetails.price}/></strong><span>USD</span>{stableDetails.change!=null&&<span data-move={movement(stableDetails.change)}>{signedValue(stableDetails.change,"%")} UTC day</span>}</div><p className="radar-calm-quote">Bid × Ask · Spread<br/>{stableDetails.bid&&stableDetails.ask?stableDetails.bid+" × "+stableDetails.ask+" · "+stableDetails.spread:"Unavailable"}{!quoteFresh&&stableDetails.bid&&<small> · Last observed</small>}</p><p>UTC day volume: {stableDetails.volume!=null?compactNumber(stableDetails.volume)+" "+symbol.split("/")[0]:"Unavailable"}</p><div>UTC day range {stableDetails.low!=null&&stableDetails.high!=null?<><div style={{position:"relative",height:5,background:"var(--line)",margin:"8px 0"}}><span style={{position:"absolute",height:11,width:3,top:-3,background:"var(--ink)",left:Math.max(0,Math.min(100,100*((stableDetails.price??stableDetails.low)-stableDetails.low)/Math.max(.000001,stableDetails.high-stableDetails.low)))+"%"}}/></div><div style={{display:"flex",justifyContent:"space-between"}}><span>{displayPrice(stableDetails.low)}</span><span>{displayPrice(stableDetails.high)}</span></div></>:"Unavailable"}</div></>;
  const research=<><details><summary>Historical research tools</summary><ChartAnalysisControls enabledFeatures={enabledAnalysis} onToggle={toggleAnalysisFeature}/>      <section className="panel mt-4 p-4 space-y-3" aria-label="Crypto intraday validation">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="eyebrow">Intraday evidence</p><h2 className="text-base font-semibold">Crypto one-minute strategy validation</h2><p className="muted text-xs">Loads up to five days of completed one-minute candles for a separate intraday test.</p></div><button type="button" className="action" disabled={interval!=="1m"||historyLoading} onClick={()=>void loadValidationHistory()}>{historyLoading?"Loading historical candles…":validationHistory?.symbol===symbol?"Reload validation history":"Load 1m validation history"}</button></div>
        {interval!=="1m"&&<p className="muted text-sm">Select the 1m interval before loading one-minute validation history. Tick and second bars are excluded from this test.</p>}
        {historyError&&<p role="alert" className="text-sm">{historyError}</p>}
        {validationHistory?.symbol===symbol&&<p className="muted text-xs">{validationHistory.bars.length.toLocaleString()} historical one-minute bars loaded · {time(validationHistory.bars[0]?.timestamp??validationHistory.asOf)} to {time(validationHistory.bars.at(-1)?.timestamp??validationHistory.asOf)} · {validationHistory.bounded?"Provider history is bounded.":"Provider history complete for the requested window."}</p>}
      </section>
      {!fast&&Boolean(bars.length)&&<div className="mt-4"><ChartAnalysisPanel symbol={symbol} bars={bars} historyBars={interval==="1m"&&validationHistory?.symbol===symbol?validationHistory.bars:bars} interval={interval} feedFresh={liveTrade} enabledFeatures={enabledAnalysis}/></div>}
      {Boolean(bars.length)&&<details className="radar-chart-source"><summary className="cursor-pointer text-xs muted">Recent OHLC and fractional volume</summary><div className="overflow-x-auto mt-2"><table className="data-table"><thead><tr><th scope="col">Time</th><th scope="col">Open</th><th scope="col">High</th><th scope="col">Low</th><th scope="col">Close</th><th scope="col">Volume</th></tr></thead><tbody>{bars.slice(-8).reverse().map((b,i)=><tr key={b.timestamp+":"+i}><td>{time(b.timestamp)}</td><td>{price(b.open)}</td><td>{price(b.high)}</td><td>{price(b.low)}</td><td>{price(b.close)}</td><td>{volume(b.volume)}</td></tr>)}</tbody></table></div></details>}
</details></>;
  const cryptoReturn=panel==="performance"?completed24h(bars,now,interval):null;
  const performance=<div className="radar-performance-chips">
    <div><span>24h completed bars</span><strong>{signedValue(cryptoReturn?.change,"%")}</strong></div>
    <div><span>UTC day</span><strong>{signedValue(quoteFresh?quoteChange:null,"%")}</strong></div>
    <small>Alpaca US crypto{cryptoReturn?" · Completed bars through "+time(cryptoReturn.end):""}</small>
  </div>;
  if(overviewSymbol)return <CryptoOverview symbol={symbol} quote={selected} bars={reading?.chart.bars??[]} now={now} loading={!active}/>;
  return <div className={"radar-redesign-page"+(chartMode?" radar-chart-page radar-pro-page":" space-y-4")}>
    {!chartMode&&    <header className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2"><h1 className="text-lg font-semibold">Cryptocurrencies</h1>
      <details className="terminal-column-help"><summary aria-label="About crypto market data">ⓘ</summary><span>Alpaca US crypto runs 24/7. Mid price is the bid/ask midpoint. Day change uses the previous UTC close. Research only.</span></details></div>
      <div className="flex items-center gap-2"><TerminalDropdown label="Sort crypto pairs" value={sort} options={[{value:"default",label:"Default"},{value:"gainers",label:"Top gainers"},{value:"losers",label:"Top losers"}]} onChange={setSort}>{sort==="default"?"Sort":sort==="gainers"?"Top gainers":"Top losers"}</TerminalDropdown>
      <button type="button" className="terminal-refresh" disabled={!active||Boolean(reading?.rateLimited)} onClick={()=>setRevision(n=>n+1)}>Refresh</button></div>
    </header>}

    {!chartMode&&<section className="panel p-4" aria-label="Cryptocurrency markets">
      {(active?.error||reading?.quoteError)&&<p className="muted mb-2 text-xs" role="status">{active?.error??reading?.quoteError}</p>}
      <div className="radar-market-table-scroll">
        <table className="data-table radar-market-table"><thead><tr><th scope="col">Pair</th><th scope="col">Mid price</th><th scope="col">UTC day change</th><th scope="col">UTC day volume</th><th scope="col">Bid</th><th scope="col">Ask</th><th scope="col">Quote time</th></tr></thead>
          <tbody aria-busy={!active}>{pairs.map(pair=>{const q=quoteMap.get(pair.symbol), old=q?stale(q.asOf):false, move=q&&!old?q.changePercent:null;return <MarketSymbolRow key={pair.symbol}>
            <th scope="row"><Link href={cryptoOverviewHref(pair.symbol)} prefetch={false} className="radar-market-identity"><CompanyLogo symbol={pair.symbol} size={24}/><span><strong>{pair.symbol}</strong><small>{pair.name}</small></span></Link></th>
            {!reading?.quotes.length&&!active?.error&&!reading?.quoteError&&!reading?.rateLimited&&reading?.status!=="unavailable"?Array.from({length:6},(_,cell)=><td key={cell} aria-hidden="true"><span className="crypto-quote-skeleton"/></td>):<>            <td className="font-semibold">{price(q?.midpoint)}{old&&<span className="badge ml-1" data-status="stale">Stale</span>}</td><td data-move={move===null||move===0?undefined:move>0?"up":"down"}>{signed(move)}</td><td>{q?.utcDay?compactNumber(q.utcDay.volume):"—"}</td><td>{price(q?.bid)}</td><td>{price(q?.ask)}</td><td className="text-xs muted">{q?time(q.asOf):"Unavailable"}</td></>}</MarketSymbolRow>;})}</tbody>
        </table>
      </div>
    </section>}
    {chartMode&&<section className="radar-chart-panel" aria-label="Crypto price chart" data-side-open={panel!==null} style={{"--radar-widget-width":panelWidth+"px"} as CSSProperties}>
      <RadarPriceChart key={symbol+interval+(preset??"recent")} bars={bars} symbol={symbol} interval={interval==="1T"?"1 tick":interval} volumeUnit={symbol.split("/")[0]} preset={preset} sourceStatus={streamLabel} intervalControls={intervalControls} rangeControls={ranges} footerStatus={footer} cryptoQuotes={reading?.quotes??[]} quoteNow={now} fullWorkspace activePanel={panel} onTogglePanel={key=>setPanel(current=>current===key?null:key)} clockLabel={new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(now)+" EAT"} now={now} forming={forming} alertObservation={liveTrade&&lastTrade?{price:lastTrade.p,asOf:lastTrade.t,source:"Alpaca US crypto executed trade"}:undefined} quoteInfo={quoteFresh&&quoteData?{bid:quoteData.bid,ask:quoteData.ask,asOf:quoteData.asOf,source:quotePanel?.source??"Alpaca US crypto"}:null} candleLive={liveRecent} referenceQuote={quoteFresh?quoteMidpoint??undefined:undefined} referenceLabel={quotePanel?quotePanel.status+" · "+quotePanel.updatedAt:"Quote unavailable"} legend={<><CompanyLogo symbol={symbol} size={18}/><strong>{symbol.replace("/","")} · {interval==="1m"?"1":interval} · Crypto</strong><span className="radar-chart-market-chip" data-state="open" title={streamLabel+" · "+(quotePanel?quotePanel.updatedAt:"Quote unavailable")}><i/>Open</span></>} loading={!active} onRetry={()=>setRevision(v=>v+1)}/>
      {panel&&<ChartResearchPanel panel={panel} symbol={symbol} watchlist={watchlist} page={watchPage} setPage={setWatchPage} quotes={displayQuotes} watchQuoteStatus={watchQuoteStatus} cryptoQuotes={reading?.quotes??[]} onClose={()=>setPanel(null)} width={panelWidth} setWidth={resizePanel} now={now} cryptoDetails={details} cryptoRisk={<CryptoRiskTest symbol={symbol} now={now}/>} cryptoPerformance={performance} stockResearch={research}/>}
    </section>}
  </div>;
}
