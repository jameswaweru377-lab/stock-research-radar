import {shareScale,shareValueCents,type Portfolio} from "../paper-portfolio";
import {marketSessionDate,marketSessionOpen} from "../studio/market-session";
import {currentSessionQuote,type SessionQuote} from "./session-quote";

export const paperSessionStorageKey="radar.paper-session.v1";
export const MAX_PAPER_OBSERVATIONS=400;
type Opening={cashCents:number;positions:{symbol:string;quantity:number}[]};
type PaperPositionValue={symbol:string;priceCents:number|null;valueCents:number|null;changePercent:number|null;asOf:string|null};
export type PaperSessionValue={equityCents:number|null;marketValueCents:number|null;startingCents:number;gainCents:number|null;returnPercent:number|null;dayBaseCents:number|null;dayChangeCents:number|null;dayReturnPercent:number|null;covered:number;total:number;positions:PaperPositionValue[];checkedAt:string|null;sessionOpen:boolean};
export type PaperObservation={at:string;revision:number;equityCents:number;dayBaseCents:number|null};
export type PaperSessionHistory={ledgerAt:string;date:string;observations:PaperObservation[]};
const safe=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0;
const firstCash=(p:Portfolio)=>p.events[0]?.kind==="start"?p.events[0].cashCents:0;
function opening(p:Portfolio,now:Date):Opening{
 const day=marketSessionDate(now);
 let cashCents=firstCash(p);
 const holdings=new Map<string,number>();
 for(const event of p.events){
   const date=marketSessionDate(new Date(event.at));
   if(!day||!date||date>=day)continue;
   cashCents=event.cashAfterCents;
   if(event.kind==="fill"){
     const o=event.order,units=Math.round(o.quantity*shareScale);
     holdings.set(o.symbol,(holdings.get(o.symbol)??0)+(o.side==="buy"?units:-units));
   }
 }
 return {cashCents,positions:[...holdings].filter(([,units])=>units>0).map(([symbol,units])=>({symbol,quantity:units/shareScale}))};
}
/** Current holdings plus positions still needed to value yesterday's close, e.g. a stock sold today. */
export function paperSessionSymbols(p:Portfolio,now:Date):string[]{
 return [...new Set([...p.positions.map(x=>x.symbol),...opening(p,now).positions.map(x=>x.symbol)])];
}
function quoteFor(symbol:string,quotes:Record<string,SessionQuote>,now:Date){
 const q=quotes[symbol],validated=q?currentSessionQuote({...q,symbol},symbol,now):null;
 return validated?.status==="current"?validated:null;
}
const roundedPrice=(price:number)=>Math.round(price*100);
function valueAt(quantity:number,price:number):number|null{
 const value=shareValueCents(quantity,roundedPrice(price));
 return safe(value)?value:null;
}
export function valuePaperSession(p:Portfolio,quotes:Record<string,SessionQuote>,now:Date):PaperSessionValue{
 const validTime=Number.isFinite(now.valueOf())&&now.valueOf()>0;
 const sessionOpen=validTime&&marketSessionOpen(now);
 const positions=p.positions.map(position=>{
   const q=quoteFor(position.symbol,quotes,now);
   const valueCents=q?valueAt(position.quantity,q.price):null;
   return {symbol:position.symbol,priceCents:valueCents!==null&&q?roundedPrice(q.price):null,valueCents,changePercent:valueCents!==null&&q?q.changePercent:null,asOf:valueCents!==null&&q?q.asOf:null};
 });
 const covered=positions.filter(x=>x.valueCents!==null).length,total=positions.length;
 const marketValue=covered===total?positions.reduce((sum,x)=>sum+(x.valueCents??0),0):null;
 const marketValueCents=safe(marketValue)?marketValue:null;
 const equity=marketValueCents===null?null:marketValueCents+p.cashCents;
 const equityCents=safe(equity)?equity:null;
 const start=firstCash(p);
 const gainCents=equityCents===null?null:equityCents-start;
 let dayBaseCents:number|null=null;
 if(sessionOpen){
   const baseline=opening(p,now);
   let value=baseline.cashCents,complete=true;
   for(const position of baseline.positions){
     const q=quoteFor(position.symbol,quotes,now);
     const prior=q&&q.previousClose!==null?valueAt(position.quantity,q.previousClose):null;
     if(prior===null){complete=false;break;}value+=prior;
   }
   if(complete&&safe(value))dayBaseCents=value;
 }
 const dayChangeCents=dayBaseCents!==null&&equityCents!==null?equityCents-dayBaseCents:null;
 return {equityCents,marketValueCents,startingCents:start,gainCents,returnPercent:gainCents!==null&&start>0?gainCents/start*100:null,dayBaseCents,dayChangeCents,dayReturnPercent:dayChangeCents!==null&&dayBaseCents!==null&&dayBaseCents>0?dayChangeCents/dayBaseCents*100:null,covered,total,positions,checkedAt:validTime?now.toISOString():null,sessionOpen};
}
export function readPaperSession(raw:string|null,p:Portfolio,now:Date):PaperSessionHistory|null{
 if(!raw||raw.length>150_000)return null;
 try{
   const h=JSON.parse(raw) as PaperSessionHistory;
   if(!h||h.ledgerAt!==p.events[0]?.at||h.date!==marketSessionDate(now)||!Array.isArray(h.observations)||h.observations.length>MAX_PAPER_OBSERVATIONS)return null;
   let last=0;
   for(const x of h.observations){
     const at=Date.parse(x?.at??"");
     if(!Number.isFinite(at)||at<=last||at>now.valueOf()||marketSessionDate(new Date(at))!==h.date||!marketSessionOpen(new Date(at))||!safe(x.revision)||x.revision<1||x.revision>p.events.length||!safe(x.equityCents)||(x.dayBaseCents!==null&&!safe(x.dayBaseCents)))return null;
     last=at;
   }
   return h;
 }catch{return null;}
}
export function appendPaperObservation(history:PaperSessionHistory|null,p:Portfolio,value:PaperSessionValue,now:Date):PaperSessionHistory|null{
 const date=marketSessionDate(now);
 if(!date||!marketSessionOpen(now)||value.equityCents===null||!value.checkedAt||Date.parse(p.events.at(-1)?.at??"")>now.valueOf())return history;
 const base=history?.ledgerAt===p.events[0]?.at&&history.date===date?history:{ledgerAt:p.events[0].at,date,observations:[]};
 const at=now.toISOString();
 const event:PaperObservation={at,revision:p.events.length,equityCents:value.equityCents,dayBaseCents:value.dayBaseCents};
 const last=base.observations.at(-1);
 if(last&&Date.parse(last.at)>now.valueOf())return base;
 const observations=last&&Math.floor(Date.parse(last.at)/60000)===Math.floor(now.valueOf()/60000)?[...base.observations.slice(0,-1),event]:[...base.observations,event];
 return {...base,observations:observations.slice(-MAX_PAPER_OBSERVATIONS)};
}
export function paperDisplayValue(value:PaperSessionValue,history:PaperSessionHistory|null,revision:number){
 const last=history?.observations.at(-1);
 if(value.equityCents!==null&&(value.sessionOpen||!last||last.revision!==revision)){
   return {equityCents:value.equityCents,gainCents:value.gainCents,returnPercent:value.returnPercent,dayChangeCents:value.dayChangeCents,dayReturnPercent:value.dayReturnPercent,at:value.checkedAt,kind:"current" as const};
 }
 if(last&&last.revision===revision){
   const gain=last.equityCents-value.startingCents;
   const dayChange=last.dayBaseCents===null?null:last.equityCents-last.dayBaseCents;
   return {equityCents:last.equityCents,gainCents:gain,returnPercent:value.startingCents>0?gain/value.startingCents*100:null,dayChangeCents:dayChange,dayReturnPercent:dayChange!==null&&last.dayBaseCents!>0?dayChange/last.dayBaseCents!*100:null,at:last.at,kind:"last-observed" as const};
 }
 return {equityCents:null,gainCents:null,returnPercent:null,dayChangeCents:null,dayReturnPercent:null,at:null,kind:"unavailable" as const};
}
