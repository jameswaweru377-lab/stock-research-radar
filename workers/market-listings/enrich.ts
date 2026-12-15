import {fact,estimateDollarVolume,normalDayVolume,median,type MarketContext,type SessionFacts} from "../../src/lib/facts";
import type {SnapshotRow} from "../../src/lib/market/listing-snapshot";
import type {ExtendedRow} from "../../src/lib/market/extended-listings";
export type EnrichContext={source:string;asOf:string;regularRows?:readonly SnapshotRow[]};
/** Pure background enrichment: no provider or R2 subrequests. */
export function enrichRows(rows:readonly (SnapshotRow|ExtendedRow)[],context:EnrichContext):MarketContext{
 const normal=new Map(context.regularRows?.map(r=>[r.symbol,r]));
 const bySymbol=new Map<string,SessionFacts>(),sectors=new Map<string,number[]>();
 for(const row of rows){
  const extended="price" in row,regular=extended?normal.get(row.symbol):row;
  const change=extended?row.change:row.session?.change,volume=extended?row.volume:row.session?.volume;
  const dollars=extended?row.dollarVolume:estimateDollarVolume(row.session?.close,volume);
  const facts:SessionFacts={gap:fact(extended?row.gap:row.session?.gap,"percent",context.source,context.asOf),spread:fact(null,"percent","No saved bid/ask quote",context.asOf),sharpDrop:fact(null,"observed","Closed one-minute regular bars not saved",context.asOf),opening:fact(null,"observed","No current regular opening-minute snapshot",context.asOf),change:fact(change,"percent",context.source,context.asOf),volume:fact(volume,"shares",context.source,context.asOf),
   relativeVolume:fact(extended?null:row.session?.relativeVolume,"multiple",context.source+" / previous 4 completed sessions",context.asOf),
   normalDayVolume:fact(extended?normalDayVolume(volume,regular?.session?.averageDailyVolume):null,"percent of normal day",context.source+" / 20 completed SIP sessions",context.asOf),
   dollarVolume:fact(dollars,"USD",context.source+(extended?"":" (close × volume estimate)"),context.asOf)};
  row.facts=facts;bySymbol.set(row.symbol,facts);
  if(regular?.sector&&!regular.etf&&change!=null&&Number.isFinite(change)&&dollars!=null&&dollars>=50000&&(!extended||row.trades>=20)){
   const group=sectors.get(regular.sector)??[];group.push(change);sectors.set(regular.sector,group);
  }
 }
 return {spy:bySymbol.get("SPY")?.change??fact(null,"percent",context.source,context.asOf),qqq:bySymbol.get("QQQ")?.change??fact(null,"percent",context.source,context.asOf),sectors:Object.fromEntries([...sectors].map(([sector,values])=>[sector,fact(median(values),"percent",context.source+" (non-thin sector median; "+values.length+" listings)",context.asOf)]))};
}

import {enrichIssuerFacts} from "./issuer-enrichment";
import type {Env} from "./snapshot";
import type {SnapshotBucket} from "./store";
export async function enrichSavedRows(rows:readonly (SnapshotRow|ExtendedRow)[],context:EnrichContext&{session:string;env:Env;bucket?:SnapshotBucket;now:Date;fetcher:typeof fetch;wait:(ms:number)=>Promise<void>;budget:number}){
 const marketContext=enrichRows(rows,context);
 const counts=context.bucket&&context.budget>0?await enrichIssuerFacts(rows,context.session,context.env,context.bucket,context.now,context.fetcher,context.wait,Math.min(13,context.budget)):{requests:0,secRequests:0,newsRequests:0};
 console.info("listing enrichment requests",counts);
 return {marketContext,...counts};
}
