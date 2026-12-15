import {readListingSymbols} from "@/lib/market/listing-snapshot.server";
import {CurrencyAmount} from "./currency";
export async function MarketsReferenceBenchmarks({total}:{total?:number}={}){
 const data=await readListingSymbols(["SPY","QQQ","DIA"]);
 const benchmarks=[["SPY","S&P 500"],["QQQ","Nasdaq 100"],["DIA","Dow Jones"]] as const;
 return <section className="markets-benchmark-grid" aria-label="Completed session benchmark ETF prices">{benchmarks.map(([symbol,name])=>{
  const session=data?.rows.find(row=>row.symbol===symbol)?.session;
  const change=session?.change;const points=session?.sparkline;
  const valid=points?.length===5&&points.every(Number.isFinite);
  const min=valid?Math.min(...points!):0,range=valid?Math.max(...points!)-min:0;
  const line=valid?points!.map((p,i)=>(i*24+2)+","+(range?29-(p-min)*24/range:16)).join(" "):null;
  return <article className="markets-benchmark-card" key={symbol} data-tone={change==null?undefined:change>0?"positive":change<0?"negative":undefined}><span className="markets-benchmark-symbol" data-symbol={symbol}>{symbol}</span><div><h2>{name} ETF</h2><strong>{session?<CurrencyAmount value={session.close}/>:"Unavailable"}</strong><small title={data?.source??"Saved listings"}>{session?.date??"Time unavailable"}</small></div><span className="markets-benchmark-change">{change==null?"Unavailable":(change>0?"+":"")+change.toFixed(2)+"%"}</span>{line&&<svg viewBox="0 0 100 32" width="92" height="32" role="img" aria-label={symbol+" five completed sessions"}><polygon points={"2,32 "+line+" 98,32"} fill="currentColor" opacity=".10"/><polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>}</article>;
 })}<article className="markets-benchmark-card markets-listing-count"><svg viewBox="0 0 24 24" width="27" height="27" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/></svg><div><strong>{(total??data?.total)?.toLocaleString("en-US")??"Unavailable"}</strong><h2>US listings</h2></div></article></section>;
}
