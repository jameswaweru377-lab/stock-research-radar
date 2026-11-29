export type Recommendation = {period:string;strongBuy:number;buy:number;hold:number;sell:number;strongSell:number};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=10000;
const date=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function parseRecommendations(raw:unknown,symbol:string,now=new Date()):Recommendation[]{
 if(!Array.isArray(raw)||raw.length>120)return [];
 const out:Recommendation[]=[];const seen=new Set<string>();
 for(const r of raw){
  if(!record(r)||r.symbol!==symbol||!date(r.period)||r.period>now.toISOString().slice(0,10)||seen.has(r.period)||!integer(r.strongBuy)||!integer(r.buy)||!integer(r.hold)||!integer(r.sell)||!integer(r.strongSell))return [];
  seen.add(r.period);out.push({period:r.period,strongBuy:r.strongBuy,buy:r.buy,hold:r.hold,sell:r.sell,strongSell:r.strongSell});
 }
 return out.sort((a,b)=>b.period.localeCompare(a.period)).slice(0,12);
}
export const recommendationCount=(r:Recommendation)=>r.strongBuy+r.buy+r.hold+r.sell+r.strongSell;
export type EarningsEstimate={fiscalDate:string;reportedDate:string|null;estimate:number|null;reported:number|null};
const number=(v:unknown):number|null=>typeof v==='string'&&/^-?\d+(\.\d+)?$/.test(v)&&Number.isFinite(Number(v))?Number(v):null;
export function parseEarnings(raw:unknown,symbol:string,now=new Date()):EarningsEstimate[]{
 if(!record(raw)||raw.symbol!==symbol||!Array.isArray(raw.quarterlyEarnings)||raw.quarterlyEarnings.length>200)return [];
 return raw.quarterlyEarnings.flatMap(r=>record(r)&&date(r.fiscalDateEnding)&&r.fiscalDateEnding<=now.toISOString().slice(0,10)?[{fiscalDate:r.fiscalDateEnding,reportedDate:date(r.reportedDate)&&r.reportedDate<=now.toISOString().slice(0,10)?r.reportedDate:null,estimate:number(r.estimatedEPS),reported:number(r.reportedEPS)}]:[]).sort((a,b)=>b.fiscalDate.localeCompare(a.fiscalDate)).slice(0,8);
}
