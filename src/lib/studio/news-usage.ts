/** Aggregate operational telemetry. No identifiers or article content may enter this module. */
export const usageSources=["alpaca","finnhub","today","stock"] as const;
export const usageMetrics=["requests","errors","rateLimited","quotaBlocked","cacheHits","examined","retained","evaluations","screened","eligible","displayed","fallbackSkipped","fallbackChecked"] as const;
export type UsageSource=typeof usageSources[number];
export type UsageMetric=typeof usageMetrics[number];
export type UsageDelta=Partial<Record<UsageMetric,number>>;
export type UsageCounter={source:UsageSource;metric:UsageMetric;count:number};
export type UsageRow=UsageCounter&{day:string;updatedAt:string};
export type UsageSnapshot={day:string;asOf:string;rows:UsageRow[];finnhub:{dayUsed:number;minuteUsed:number;dayLimit:number;minuteLimit:number}};
type Observer=(source:UsageSource,delta:UsageDelta)=>void;
// The Worker entry and generated OpenNext bundle can be separate modules in the
// same isolate. Share only the observer, not counters or authorization material.
const host=globalThis as typeof globalThis&{__radarNewsUsageObserverV1?:Observer};
export function installNewsUsageObserver(observer:Observer){host.__radarNewsUsageObserverV1=observer;}
export function recordNewsUsage(source:UsageSource,delta:UsageDelta){
 try{host.__radarNewsUsageObserverV1?.(source,delta);}catch{/* Observability must never change evidence or ranking. */}
}
export function addUsageCounters(target:Map<string,UsageCounter>,source:UsageSource,delta:UsageDelta){
 if(!usageSources.includes(source))return;
 for(const metric of usageMetrics){
  const count=delta[metric];
  if(typeof count!=="number"||!Number.isSafeInteger(count)||count<1)continue;
  const key=source+":"+metric;
  target.set(key,{source,metric,count:Math.min(99999,(target.get(key)?.count??0)+count)});
 }
}
const isRecord=(v:unknown):v is Record<string,unknown>=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const date=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v));
const stamp=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const int=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=2147483647;
export function validateUsageSnapshot(v:unknown):UsageSnapshot|null{
 if(!isRecord(v)||!date(v.day)||!stamp(v.asOf)||!Array.isArray(v.rows)||v.rows.length>364||!isRecord(v.finnhub))return null;
 const day=v.day,asOf=v.asOf,quota=v.finnhub;
 if(!int(quota.dayUsed)||!int(quota.minuteUsed)||quota.dayLimit!==100||quota.minuteLimit!==20||quota.dayUsed>quota.dayLimit||quota.minuteUsed>quota.minuteLimit||new Date(asOf).toISOString().slice(0,10)!==day)return null;
 const earliest=new Date(Date.parse(day)-6*86400000).toISOString().slice(0,10);
 const seen=new Set<string>(),rows:UsageRow[]=[];
 for(const r of v.rows){
  if(!isRecord(r)||!date(r.day)||r.day<earliest||r.day>day||!stamp(r.updatedAt)||!int(r.count)||!usageSources.includes(r.source as UsageSource)||!usageMetrics.includes(r.metric as UsageMetric))return null;
  const key=[r.day,r.source,r.metric].join(":");if(seen.has(key))return null;seen.add(key);
  rows.push({day:r.day,source:r.source as UsageSource,metric:r.metric as UsageMetric,count:r.count,updatedAt:r.updatedAt});
 }
 return {day,asOf,rows,finnhub:{dayUsed:quota.dayUsed,minuteUsed:quota.minuteUsed,dayLimit:quota.dayLimit,minuteLimit:quota.minuteLimit}};
}
export function usageCount(snapshot:UsageSnapshot,source:UsageSource,metric:UsageMetric,day=snapshot.day):number|null{
 const rows=snapshot.rows.filter(row=>row.day===day&&row.source===source);
 return rows.length?rows.find(row=>row.metric===metric)?.count??0:null;
}
