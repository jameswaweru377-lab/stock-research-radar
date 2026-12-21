/** asOf is SentiSense's own date for the consensus; retrievedAt is when this site fetched it. */
export type TargetBand={low:number;mean:number;high:number;analysts:number;asOf:string;referencePrice:number|null;retrievedAt?:string};
export type AnalystIdentity={slug:string;name:string};
export type AnalystCall={date:string;target:number;url:string};
export type DailyClose={date:string;close:number};
export type Accuracy={evaluated:number;hits:number;rate:number|null;meanErrorPercent:number|null};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const text=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=120;
const slug=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,99}$/.test(v);
const safeUrl=(v:unknown):v is string=>{if(typeof v!=='string'||v.length>1000)return false;try{return new URL(v).protocol==='https:'}catch{return false}};
export function parseTargetBand(raw:unknown,symbol:string,now=new Date()):TargetBand|null{
 if(!record(raw)||!record(raw.data))return null;
 const d=raw.data;
 if(d.ticker!==symbol||!positive(d.targetLow)||!positive(d.targetMean)||!positive(d.targetHigh)||d.targetLow>d.targetMean||d.targetMean>d.targetHigh||typeof d.numberOfAnalysts!=='number'||!Number.isSafeInteger(d.numberOfAnalysts)||d.numberOfAnalysts<1||d.numberOfAnalysts>10000||typeof d.updatedAt!=='string'||!Number.isFinite(Date.parse(d.updatedAt))||Date.parse(d.updatedAt)>now.getTime())return null;
 return {low:d.targetLow,mean:d.targetMean,high:d.targetHigh,analysts:d.numberOfAnalysts,asOf:new Date(d.updatedAt).toISOString(),referencePrice:positive(d.currentPrice)?d.currentPrice:null};
}
export function parseIdentities(raw:unknown,symbol:string):AnalystIdentity[]{
 if(!record(raw)||!record(raw.data)||raw.data.ticker!==symbol||!Array.isArray(raw.data.coverage)||raw.data.coverage.length>100)return [];
 const seen=new Set<string>();const out:AnalystIdentity[]=[];
 for(const firm of raw.data.coverage){if(!record(firm)||!Array.isArray(firm.analysts))continue;
 for(const a of firm.analysts){if(record(a)&&slug(a.slug)&&text(a.name)&&!seen.has(a.slug)){seen.add(a.slug);out.push({slug:a.slug,name:a.name});if(out.length===2)return out}}}
 return out;
}
export function parseCalls(raw:unknown,symbol:string,now=new Date()):AnalystCall[]{
 if(!record(raw)||!Array.isArray(raw.data)||raw.data.length>25)return [];
 const seen=new Set<string>();const out:AnalystCall[]=[];
 for(const d of raw.data){if(!record(d)||d.ticker!==symbol||!day(d.publishedDate)||d.publishedDate>now.toISOString().slice(0,10)||!positive(d.adjPriceTarget)||!safeUrl(d.newsUrl))continue;
 // Do not score multiple reports of the same analyst/ticker/day; conflicting same-day targets are ambiguous.
 if(seen.has(d.publishedDate)){const i=out.findIndex(x=>x.date===d.publishedDate);if(i>=0&&out[i].target!==d.adjPriceTarget)out.splice(i,1);continue}
 seen.add(d.publishedDate);out.push({date:d.publishedDate,target:d.adjPriceTarget,url:d.newsUrl});
 }
 return out;
}
const addDays=(d:string,n:number)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
/** A standardized 365-calendar-day terminal close benchmark, not an inferred analyst horizon. */
export function evaluateCalls(calls:readonly AnalystCall[],prices:readonly DailyClose[],now=new Date()):Accuracy{
 const today=now.toISOString().slice(0,10);let evaluated=0,hits=0,error=0;
 for(const call of calls){if(!day(call.date)||!positive(call.target))continue;
 const due=addDays(call.date,365),latest=addDays(due,7);
 if(latest>=today)continue;
 const eligible=prices.filter(p=>day(p.date)&&p.date>=due&&p.date<=latest&&p.date<today&&positive(p.close)).sort((a,b)=>a.date.localeCompare(b.date));
 if(!eligible.length)continue;
 const e=Math.abs(eligible[0].close-call.target)/call.target*100;
 evaluated++;error+=e;if(e<=10)hits++;
 }
 return {evaluated,hits,rate:evaluated>=5?100*hits/evaluated:null,meanErrorPercent:evaluated>=5?error/evaluated:null};
}
