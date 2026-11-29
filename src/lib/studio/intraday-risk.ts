import {deriveStudioSnapshot} from "./snapshot-logic";
import type {StudioSnapshot} from "./types";

export const RISK_MAX_SYMBOLS=80;
/** Preserve the research cohort, then add the largest absolute completed-day movers. */
export function riskWatchSymbols(core:readonly string[], rows:readonly {symbol:string;status:string;returnPercent:number|null}[]):string[]{
 const valid=(s:string)=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(s);
 const baseline=[...new Set(core.filter(valid))];
 const movers=rows.filter(r=>r.status==="ok"&&valid(r.symbol)&&typeof r.returnPercent==="number"&&Number.isFinite(r.returnPercent)).sort((a,b)=>Math.abs(b.returnPercent!)-Math.abs(a.returnPercent!)||a.symbol.localeCompare(b.symbol));
 return [...new Set([...baseline,...movers.map(r=>r.symbol)])].slice(0,RISK_MAX_SYMBOLS).sort();
}
export const RISK_INTERVAL=60_000;
export const RISK_SOURCE="Alpaca IEX 5-minute bars" as const;
export type RiskSignal={status:"ok"|"review"|"unavailable";asOf:string|null;change30m:number|null;change60m:number|null;drawdown:number|null};
export type RiskReading={source:typeof RISK_SOURCE;checkedAt:string;sessionExpected:boolean;signals:Record<string,RiskSignal>};
const unavailable=():RiskSignal=>({status:"unavailable",asOf:null,change30m:null,change60m:null,drawdown:null});
const ny=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export function regularSessionExpected(now:Date){
 const parts=Object.fromEntries(ny.formatToParts(now).map(p=>[p.type,p.value]));
 const minute=Number(parts.hour)*60+Number(parts.minute);
 return !["Sat","Sun"].includes(parts.weekday)&&minute>=570&&minute<960;
}
export function assessIntradayRisk(raw:unknown,now:Date):RiskSignal{
 if(!Array.isArray(raw)||raw.length>20)return unavailable();
 const rows:{time:number;close:number}[]=[];
 for(const b of raw){
  if(!b||typeof b.t!=="string"||typeof b.c!=="number"||!Number.isFinite(b.c)||b.c<=0)return unavailable();
  const time=Date.parse(b.t);
  if(!Number.isFinite(time)||time>now.valueOf()-5*RISK_INTERVAL||time<now.valueOf()-80*RISK_INTERVAL||time<=(rows.at(-1)?.time??0))return unavailable();
  rows.push({time,close:b.c});
 }
 const latest=rows.at(-1);
 if(!latest||now.valueOf()-latest.time>15*RISK_INTERVAL)return unavailable();
 const change=(minutes:number)=>{
  const target=latest.time-minutes*RISK_INTERVAL;
  const previous=rows.findLast(r=>r.time<=target&&target-r.time<=5*RISK_INTERVAL);
  return previous?Number(((latest.close/previous.close-1)*100).toFixed(2)):null;
 };
 const change30m=change(30),change60m=change(60);
 const recent=rows.filter(r=>latest.time-r.time<=60*RISK_INTERVAL);
 const drawdown=recent.length>=2?Number(((latest.close/Math.max(...recent.map(r=>r.close))-1)*100).toFixed(2)):null;
 const review=(change30m!==null&&change30m<=-5)||(change60m!==null&&change60m<=-8)||(drawdown!==null&&drawdown<=-8);
 return {status:review?"review":change30m===null&&change60m===null?"unavailable":"ok",asOf:new Date(latest.time+5*RISK_INTERVAL).toISOString(),change30m,change60m,drawdown};
}
export function applyIntradayRisk(snapshot:StudioSnapshot,reading:RiskReading|null,now:Date,holds:Record<string,RiskSignal>={}):StudioSnapshot{
 const session=regularSessionExpected(now);
 const age=reading?now.valueOf()-Date.parse(reading.checkedAt):Infinity;
 const current=!!reading&&Number.isFinite(age)&&age>=-RISK_INTERVAL&&age<=3*RISK_INTERVAL;
 const companies=snapshot.companies.map(company=>{
  const signal=current?reading?.signals[company.symbol]:undefined;
  const review=holds[company.symbol]??(signal?.status==="review"?signal:undefined);
  if(review)return {...company,status:"under-review" as const,score:null,cautions:[`Intraday price-risk flag: IEX 30-minute change ${review.change30m??"unavailable"}%, 60-minute change ${review.change60m??"unavailable"}%, recent drawdown ${review.drawdown??"unavailable"}%. Verify the price movement; ranking paused.`,...company.cautions]};
  if(session&&(!signal||signal.status!=="ok")&&company.status==="researched")return {...company,status:"insufficient" as const,score:null,cautions:["Current intraday price-risk evidence unavailable; ranking withheld during expected regular trading hours.",...company.cautions]};
  return company;
 });
 return {...deriveStudioSnapshot(snapshot.market,companies,snapshot.news,new Date(snapshot.generatedAt)),discovery:snapshot.discovery,modelVersion:snapshot.modelVersion};
}
