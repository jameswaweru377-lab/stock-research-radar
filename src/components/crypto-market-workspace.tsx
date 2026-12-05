"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { cryptoPairs, cryptoChartHref, cryptoIntervals, cryptoObservationStatus, isFastCryptoInterval, liveCryptoBars, type CryptoPair, type CryptoInterval, type CryptoReading } from "../lib/market/crypto-market";
import {useCryptoStream} from "./use-crypto-stream";
import type { ChartBar, ChartTrade } from "../lib/market/chart-intervals";

const price = (n: number | null | undefined) => n == null ? "Unavailable" : n.toLocaleString("en-US", {style:"currency",currency:"USD",minimumFractionDigits:n<10?4:2,maximumFractionDigits:n<10?6:2});
const time = (t: string) => new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date(t))+" EAT";
const signed = (n: number | null) => n === null ? "Unavailable" : (n>0?"+":"")+n.toFixed(2)+"%";
const volume = (v: number) => v.toLocaleString("en-US",{maximumFractionDigits:8});
const intervalLabel = (v: CryptoInterval) => v==="1T"?"1 tick":v;
type FetchState = {key:string; reading:CryptoReading|null; error:string|null};
function CryptoCandles({bars, interval, symbol}:{bars:ChartBar[];interval:CryptoInterval;symbol:CryptoPair}) {
  const [cursor,setCursor] = useState<number|null>(null);
  if (!bars.length) return <div className="grid min-h-64 place-items-center muted" role="status">No verified chart observations available.</div>;
  const w=900,h=350,left=14,right=793,top=15,bottom=258;
  const low=Math.min(...bars.map(b=>b.low)), high=Math.max(...bars.map(b=>b.high));
  const pad=Math.max((high-low)*.08,high*.0002,1e-8), min=Math.max(0,low-pad), max=high+pad;
  const start=Date.parse(bars[0].timestamp), end=Date.parse(bars.at(-1)!.timestamp);
  const x=(i:number)=>interval==="1T" || end===start ? left+10+(i+.5)*(right-left-20)/bars.length : left+10+(Date.parse(bars[i].timestamp)-start)/(end-start)*(right-left-20);
  const y=(n:number)=>top+(max-n)/(max-min)*(bottom-top);
  const maxVol=Math.max(...bars.map(b=>b.volume),1e-12);
  const candleWidth=Math.max(1,Math.min(11,(right-left)/Math.max(bars.length,10)*.6));
  const active=bars[cursor===null?bars.length-1:Math.min(cursor,bars.length-1)];
  return <div className="min-w-0">
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums" aria-label="Selected candle">
      <strong>{time(active.timestamp)}</strong><span>O {price(active.open)}</span><span>H {price(active.high)}</span><span>L {price(active.low)}</span><span>C {price(active.close)}</span><span>Volume {volume(active.volume)} {symbol.split("/")[0]}</span>
    </div>
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full min-h-48" role="img" aria-label={symbol+" "+intervalLabel(interval)+" candlestick and volume chart"}
      onPointerMove={event=>{const rect=event.currentTarget.getBoundingClientRect();const target=(event.clientX-rect.left)/rect.width*w;let nearest=0;for(let i=1;i<bars.length;i++) if(Math.abs(x(i)-target)<Math.abs(x(nearest)-target)) nearest=i;setCursor(nearest);}}
      onPointerLeave={()=>setCursor(null)}>
      {[0,.25,.5,.75,1].map(f=><g key={f}><line x1={left} x2={right} y1={top+(bottom-top)*f} y2={top+(bottom-top)*f} stroke="var(--line)"/><text x={right+8} y={top+(bottom-top)*f+4} fill="var(--sub)" fontSize="12">{price(max-(max-min)*f)}</text></g>)}
      {bars.map((b,i)=>{const color=b.close>=b.open?"#16a34a":"#dc2626";return <g key={b.timestamp+":"+i}><line x1={x(i)} x2={x(i)} y1={y(b.high)} y2={y(b.low)} stroke={color}/><rect x={x(i)-candleWidth/2} y={Math.min(y(b.open),y(b.close))} width={candleWidth} height={Math.max(1,Math.abs(y(b.close)-y(b.open)))} fill={color}/><rect x={x(i)-candleWidth/2} y={309-b.volume/maxVol*36} width={candleWidth} height={b.volume/maxVol*36} fill={color} opacity=".6"/></g>;})}
      {[0,.33,.67,1].map(f=>Math.round((bars.length-1)*f)).filter((v,i,a)=>a.indexOf(v)===i).map(i=><text key={i} x={Math.max(65,Math.min(right-60,x(i)))} y="332" textAnchor="middle" fill="var(--sub)" fontSize="11">{time(bars[i].timestamp).replace(" EAT","")}</text>)}
      {cursor!==null&&<line x1={x(Math.min(cursor,bars.length-1))} x2={x(Math.min(cursor,bars.length-1))} y1={top} y2="309" stroke="var(--sub)" strokeDasharray="4 4"/>}
    </svg>
  </div>;
}

export function CryptoMarketWorkspace({chartSymbol}: {chartSymbol?:CryptoPair} = {}) {
  const chartMode=chartSymbol!==undefined;
  const symbol=chartSymbol??"BTC/USD";
  const [interval,setIntervalValue] = useState<CryptoInterval>(chartMode?"1s":"1m");
  const [state,setState] = useState<FetchState|null>(null);
  const [revision,setRevision] = useState(0);
  const [sort,setSort] = useState<"default"|"gainers"|"losers">("default");
  const [now,setNow] = useState(()=>Date.now());
  const stream=useCryptoStream(symbol,chartMode);
  const [sampled,setSampled]=useState<{symbol:CryptoPair;trades:ChartTrade[]} | null>(null);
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
  const latestQuote=stream.quote&&(!selected||stream.quote.t>=selected.asOf)?{asOf:stream.quote.t,midpoint:(stream.quote.bp+stream.quote.ap)/2}:selected;
  const observed=useMemo(()=>[...(sampled?.symbol===symbol?sampled.trades:[]),...stream.trades],[sampled,symbol,stream.trades]);
  const lastTrade=useMemo(()=>[...(reading?.chart.trades??[]),...observed].sort((a,b)=>a.t.localeCompare(b.t)).at(-1),[reading,observed]);
  const recentTrade=lastTrade&&(!selected?.trade||lastTrade.t>=selected.trade.asOf)?{price:lastTrade.p,asOf:lastTrade.t}:selected?.trade;
  const chartNow=Math.max(now,lastTrade?Date.parse(lastTrade.t):0);
  const bars=useMemo(()=>liveCryptoBars(interval,reading?.chart.bars??[],reading?.chart.trades??[],observed,chartNow,reading?.chart.through),[interval,reading,observed,chartNow]);
  const liveRecent=streamReady&&stream.receivedAt!==null&&now-stream.receivedAt<=30000&&Math.max(latestQuote?Date.parse(latestQuote.asOf):0,recentTrade?Date.parse(recentTrade.asOf):0)>=now-30000;
  const streamLabel=liveRecent?"LIVE · Alpaca US crypto stream":streamReady?"Connected · waiting for fresh observations":stream.connection==="paused"?"Stream paused":stream.connection==="fallback"?"Reconnecting · REST fallback": "Connecting to live stream";
  return <div className="space-y-4 radar-redesign-page">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>{chartMode&&<Link href="/crypto-markets" prefetch={false} className="control mb-2">← Cryptocurrencies</Link>}<p className="eyebrow">24/7 spot market</p><h1 className="text-2xl font-semibold">{chartMode?symbol+" Chart":"Cryptocurrencies"}</h1><p className="muted text-sm">{chartMode?"Live cryptocurrency price and volume chart.":"Live market research outside US stock trading hours. Select a cryptocurrency to open its chart."}</p></div>
      <div className="flex flex-wrap items-center gap-2"><span className="badge" data-status={chartMode?(liveRecent?"ok":"stale"):reading?.status==="ok"?"ok":reading?"stale":undefined}>{chartMode?streamLabel:!active?"Connecting":reading?.rateLimited?"Rate limit, cooling down":reading?.status==="ok"&&reading.quotes.some(q=>!stale(q.asOf))?"Market data connected":reading?.status==="partial"?"Partial feed":"Feed unavailable"}</span><button type="button" className="control" disabled={!active||Boolean(reading?.rateLimited)} onClick={()=>setRevision(n=>n+1)}>Refresh</button></div>
    </header>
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
    {chartMode&&<section className="panel p-4 space-y-3" aria-label="Crypto price chart">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold">{cryptoPairs.find(p=>p.symbol===symbol)?.name} <span className="muted">{symbol}</span></h2><strong className="text-2xl tabular-nums">{price(latestQuote?.midpoint)}</strong>{latestQuote&&stale(latestQuote.asOf)&&<span className="badge ml-2" data-status="stale">Stale quote</span>}
          <p className="text-xs muted">{recentTrade?("Last executed trade "+price(recentTrade.price)+" · "+time(recentTrade.asOf)):"Last executed trade unavailable"}</p></div>
        <nav className="flex flex-wrap gap-2" aria-label="Cryptocurrency chart pairs">{cryptoPairs.map(p=><Link className={p.symbol===symbol?"action":"control"} href={cryptoChartHref(p.symbol)} prefetch={false} key={p.symbol} aria-current={p.symbol===symbol?"page":undefined}>{p.symbol}</Link>)}</nav>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Chart interval">{cryptoIntervals.map(v=><button type="button" key={v} className={v===interval?"action":"control"} aria-pressed={interval===v} onClick={()=>setIntervalValue(v)}>{intervalLabel(v)}</button>)}</div>
      <p className="muted text-xs">{isFastCryptoInterval(interval)?"Actual executed trades update each candle as they arrive. Empty seconds are omitted.":"Completed provider bars may include quote midpoints. The forming candle uses observed trades and its volume may be incomplete until historical data refreshes."}</p>
      <p className="muted text-xs" role="status">{active?.error??reading?.chart.error??(!active?"Loading chart…":bars.at(-1)?("Last candle "+time(bars.at(-1)!.timestamp)):"Chart unavailable")}{reading?.chart.bounded?" · Showing a bounded recent window.":""}</p>
      <p className="muted text-xs" role="status">{stream.reason&&stream.connection==="fallback"?stream.reason+" · ":""}{liveRecent?"Streaming observations as they arrive.":streamReady?"Connected, but waiting for recent trades or quotes.":stream.connection==="paused"?"Updates pause while hidden.":"REST fallback refreshes about every 3 seconds while visible."}{recentTrade&&" · Last trade "+Math.max(0,Math.floor((now-Date.parse(recentTrade.asOf))/1000))+"s ago"}</p>
      <CryptoCandles key={symbol+interval} bars={bars} symbol={symbol} interval={interval}/>
      {Boolean(bars.length)&&<details><summary className="cursor-pointer text-xs muted">Recent OHLC and fractional volume</summary><div className="overflow-x-auto mt-2"><table className="data-table"><thead><tr><th scope="col">Time</th><th scope="col">Open</th><th scope="col">High</th><th scope="col">Low</th><th scope="col">Close</th><th scope="col">Volume</th></tr></thead><tbody>{bars.slice(-8).reverse().map((b,i)=><tr key={b.timestamp+":"+i}><td>{time(b.timestamp)}</td><td>{price(b.open)}</td><td>{price(b.high)}</td><td>{price(b.low)}</td><td>{price(b.close)}</td><td>{volume(b.volume)}</td></tr>)}</tbody></table></div></details>}
    </section>}
    <div className="panel p-4"><h2 className="font-semibold">Research-only testing</h2><p className="muted text-sm">Crypto trades on a separate 24/7 schedule. Stock momentum scores and equity volume thresholds are not applied here. No orders are placed. Prices are sourced from Alpaca and are not consolidated across crypto exchanges.</p></div>
  </div>;
}
