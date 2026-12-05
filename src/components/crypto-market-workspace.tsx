"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { cryptoPairs, cryptoChartHref, cryptoIntervals, cryptoObservationStatus, isFastCryptoInterval, isFreshCryptoStreamObservation, liveCryptoBars, selectLatestCryptoQuote, type CryptoPair, type CryptoInterval, type CryptoReading } from "../lib/market/crypto-market";
import {useCryptoStream} from "./use-crypto-stream";
import { requestedLayout } from "../lib/market/chart-layouts";
import { RadarPriceChart } from "./radar-price-chart";
import { ChartAnalysisPanel } from "./chart-analysis-panel";
import { ChartInstrumentHeader } from "./chart-instrument-header";
import type { ChartRange } from "../lib/market/chart-tools";
import type { ChartTrade, ChartBar } from "../lib/market/chart-intervals";

const price = (n: number | null | undefined) => n == null ? "Unavailable" : n.toLocaleString("en-US", {style:"currency",currency:"USD",minimumFractionDigits:n<10?4:2,maximumFractionDigits:n<10?6:2});
const time = (t: string) => new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date(t))+" EAT";
const signed = (n: number | null) => n === null ? "Unavailable" : (n>0?"+":"")+n.toFixed(2)+"%";
const volume = (v: number) => v.toLocaleString("en-US",{maximumFractionDigits:8});
const intervalLabel = (v: CryptoInterval) => v==="1T"?"1 tick":v;
type FetchState = {key:string; reading:CryptoReading|null; error:string|null};
export function CryptoMarketWorkspace({chartSymbol}: {chartSymbol?:CryptoPair} = {}) {
  const chartMode=chartSymbol!==undefined;
  const symbol=chartSymbol??"BTC/USD";
  const [preset,setPreset]=useState<ChartRange|null>(null);
  const [interval,setIntervalValue] = useState<CryptoInterval>(chartMode?"1s":"1m");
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
  const requestKey=(chartMode?"chart":"quotes")+":"+symbol+":"+interval+":"+revision;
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
      let delay=chartMode?(streamReady?15000:3000):10000;
      try{
        const response=await fetch("/api/crypto/market?"+new URLSearchParams(chartMode?{symbol,interval}:{view:"quotes"}),{credentials:"same-origin",cache:"no-store",signal:controller.signal});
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
  },[requestKey,symbol,interval,chartMode,streamReady]);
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
  const latestQuote=quoteData?{asOf:quoteData.asOf,midpoint:quoteData.bid/2+quoteData.ask/2}:null;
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
  const streamLabel=liveRecent?"LIVE · Alpaca US crypto stream":streamReady?"Connected · waiting for fresh observations":stream.connection==="paused"?"Stream paused":stream.connection==="fallback"?"Reconnecting · REST fallback": "Connecting to live stream";
  const quoteChange=selected&&!stale(selected.asOf)?selected.changePercent:null;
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
  const intervalControls=<div className="radar-chart-intervals" role="group" aria-label="Chart interval">{cryptoIntervals.map(v=><button type="button" key={v} className={v===interval?"action":"control"} aria-pressed={interval===v} onClick={()=>{setPreset(null);setIntervalValue(v);}}>{intervalLabel(v)}</button>)}</div>;
  const ranges=<div className="radar-chart-range-deck" role="group" aria-label="Historical time range">{(["1H","1D","5D","All"] as ChartRange[]).map(value=><button key={value} aria-pressed={preset===value} onClick={()=>{setPreset(value);setIntervalValue(value==="1H"?"1m":value==="1D"?"15m":"1h");}}>{value}</button>)}</div>;
  const footer=<><span role="status">{active?.error??reading?.chart.error??(!active?"Loading chart…":bars.at(-1)?("Last candle "+time(bars.at(-1)!.timestamp)):"Chart unavailable")}{reading?.chart.bounded?" · Showing a bounded recent window.":""}</span><span role="status">{stream.reason&&stream.connection==="fallback"?stream.reason+" · ":""}{liveRecent?"Streaming observations as they arrive.":streamReady?"Connected, but waiting for recent trades or quotes.":stream.connection==="paused"?"Updates pause while hidden.":"REST fallback refreshes about every 3 seconds while visible."}{recentTrade&&" · Last trade "+Math.max(0,Math.floor((now-Date.parse(recentTrade.asOf))/1000))+"s ago"}</span><span className="radar-chart-footer-source">Alpaca US crypto · {reading?"Retrieved "+time(reading.retrievedAt):"Awaiting observations"}</span><details className="radar-source-disclosure"><summary>Data coverage</summary><p>{interval.endsWith("s")?"Second-level OHLC uses observed Alpaca bid/ask midpoint updates. Volume remains actual executed trade size. Empty quote intervals are omitted, and no prices are interpolated.":"1-tick bars use actual executed trades. Completed provider bars may include quote midpoints. The forming candle uses observed trades and its volume may be incomplete until historical data refreshes."} Available crypto history only. Crypto trades 24/7, separate from stocks. Prices are not consolidated across crypto exchanges. Research only; no orders are placed.</p></details></>;
  return <div className={"radar-redesign-page"+(chartMode?" radar-chart-page radar-pro-page":" space-y-4")}>
    {chartMode?<ChartInstrumentHeader symbol={symbol} crypto price={price(latestQuote?.midpoint)} priceLabel={latestQuote?(quoteStatus==="STALE"?"Stale bid/ask midpoint":"Bid/ask midpoint"):"Quote unavailable"} status={streamLabel} marketOpen={liveRecent} change={quoteChange!==null?<><strong data-move={quoteChange>=0?"up":"down"}>{signed(quoteChange)}</strong><small>UTC day change</small></>:null} observation={recentTrade?<>Last executed trade {price(recentTrade.price)} · {time(recentTrade.asOf)}</>:"Last executed trade unavailable"} quote={quotePanel} actions={<><Link href="/crypto-markets" prefetch={false} className="control">Crypto</Link><button type="button" className="control" disabled={!active||Boolean(reading?.rateLimited)} onClick={()=>setRevision(n=>n+1)}>Refresh</button></>}/>:
    <header className={"flex flex-wrap items-end justify-between gap-3"+(chartMode?" radar-crypto-heading":"")}>
      <div>{chartMode?<div className="radar-crypto-title"><Link href="/crypto-markets" prefetch={false} className="control">← Crypto</Link><h1>{symbol} Chart <span>24/7 spot</span></h1></div>:<><p className="eyebrow">24/7 spot market</p><h1 className="text-2xl font-semibold">Cryptocurrencies</h1><p className="muted text-sm">Live market research outside US stock trading hours. Select a cryptocurrency to open its chart.</p></>}</div>
      <div className="flex flex-wrap items-center gap-2"><span className="badge" data-status={chartMode?(liveRecent?"ok":"stale"):reading?.status==="ok"?"ok":reading?"stale":undefined}>{chartMode?streamLabel:!active?"Connecting":reading?.rateLimited?"Rate limit, cooling down":reading?.status==="ok"&&reading.quotes.some(q=>!stale(q.asOf))?"Market data connected":reading?.status==="partial"?"Partial feed":"Feed unavailable"}</span><button type="button" className="control" disabled={!active||Boolean(reading?.rateLimited)} onClick={()=>setRevision(n=>n+1)}>Refresh</button></div>
    </header>}
    {!chartMode&&<section className="panel p-4" aria-label="Cryptocurrency markets">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="font-semibold">Market overview</h2><p className="muted text-xs">Alpaca US crypto · {reading?.quotes.length??0}/{cryptoPairs.length} pairs · USD · quotes refresh every 10 seconds while visible</p></div>
        <label className="flex gap-2 items-center text-xs">Sort <select className="control" value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="default">Default</option><option value="gainers">Top gainers</option><option value="losers">Top losers</option></select></label>
      </div>
      <p className="muted my-2 text-xs" role="status">{active?.error??reading?.quoteError??(reading?("Last received "+time(reading.retrievedAt)):"Loading market quotes…")}</p>
      <div className="overflow-x-auto">
        <table className="data-table"><thead><tr><th scope="col">Pair</th><th scope="col">Mid price</th><th scope="col">UTC day change</th><th scope="col">Bid</th><th scope="col">Ask</th><th scope="col">Quote time</th></tr></thead>
          <tbody>{pairs.map(pair=>{const q=quoteMap.get(pair.symbol), old=q?stale(q.asOf):false, move=q&&!old?q.changePercent:null;return <tr key={pair.symbol}>
            <th scope="row"><Link href={cryptoChartHref(pair.symbol)} prefetch={false} className="block text-left font-semibold underline-offset-4 hover:underline">{pair.symbol}<span className="block text-xs muted font-normal">{pair.name}</span></Link></th>
            <td className="font-semibold">{price(q?.midpoint)}{old&&<span className="badge ml-1" data-status="stale">Stale</span>}</td><td data-move={move===null||move===0?undefined:move>0?"up":"down"}>{signed(move)}</td><td>{price(q?.bid)}</td><td>{price(q?.ask)}</td><td className="text-xs muted">{q?time(q.asOf):"Unavailable"}</td></tr>;})}</tbody>
        </table>
      </div>
      <p className="muted text-xs mt-3">Mid price = (bid + ask) / 2. Daily change compares a fresh midpoint with the prior UTC day’s closing bar, not a rolling 24-hour return. Feed covers Alpaca US only.</p>
    </section>}
    {chartMode&&<section className="radar-chart-panel" aria-label="Crypto price chart">
      <RadarPriceChart key={symbol+interval+(preset??"recent")} bars={bars} symbol={symbol} interval={intervalLabel(interval)} volumeUnit={symbol.split("/")[0]} preset={preset} sourceStatus={streamLabel} intervalControls={intervalControls} rangeControls={ranges} footerStatus={footer} cryptoQuotes={reading?.quotes??[]} quoteNow={now}/>
      <section className="panel mt-4 p-4 space-y-3" aria-label="Crypto intraday validation">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="eyebrow">Intraday evidence</p><h2 className="text-base font-semibold">Crypto one-minute strategy validation</h2><p className="muted text-xs">Loads up to five days of completed one-minute candles for a separate intraday test.</p></div><button type="button" className="action" disabled={interval!=="1m"||historyLoading} onClick={()=>void loadValidationHistory()}>{historyLoading?"Loading historical candles…":validationHistory?.symbol===symbol?"Reload validation history":"Load 1m validation history"}</button></div>
        {interval!=="1m"&&<p className="muted text-sm">Select the 1m interval before loading one-minute validation history. Tick and second bars are excluded from this test.</p>}
        {historyError&&<p role="alert" className="text-sm">{historyError}</p>}
        {validationHistory?.symbol===symbol&&<p className="muted text-xs">{validationHistory.bars.length.toLocaleString()} historical one-minute bars loaded · {time(validationHistory.bars[0]?.timestamp??validationHistory.asOf)} to {time(validationHistory.bars.at(-1)?.timestamp??validationHistory.asOf)} · {validationHistory.bounded?"Provider history is bounded.":"Provider history complete for the requested window."}</p>}
      </section>
      {Boolean(bars.length)&&<div className="mt-4"><ChartAnalysisPanel symbol={symbol} bars={bars} historyBars={interval==="1m"&&validationHistory?.symbol===symbol?validationHistory.bars:bars} interval={interval} feedFresh={liveTrade}/></div>}
      {Boolean(bars.length)&&<details className="radar-chart-source"><summary className="cursor-pointer text-xs muted">Recent OHLC and fractional volume</summary><div className="overflow-x-auto mt-2"><table className="data-table"><thead><tr><th scope="col">Time</th><th scope="col">Open</th><th scope="col">High</th><th scope="col">Low</th><th scope="col">Close</th><th scope="col">Volume</th></tr></thead><tbody>{bars.slice(-8).reverse().map((b,i)=><tr key={b.timestamp+":"+i}><td>{time(b.timestamp)}</td><td>{price(b.open)}</td><td>{price(b.high)}</td><td>{price(b.low)}</td><td>{price(b.close)}</td><td>{volume(b.volume)}</td></tr>)}</tbody></table></div></details>}
    </section>}
    {!chartMode&&<div className="panel p-4"><h2 className="font-semibold">Research-only testing</h2><p className="muted text-sm">Crypto trades on a separate 24/7 schedule. Stock momentum scores and equity volume thresholds are not applied here. No orders are placed. Prices are sourced from Alpaca and are not consolidated across crypto exchanges.</p></div>}
  </div>;
}
