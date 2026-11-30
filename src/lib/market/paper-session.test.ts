import {describe,it,expect} from "vitest";
import {createPortfolio,proposeOrder,approveOrder,type Portfolio,type OrderInput} from "../paper-portfolio";
import {paperSessionSymbols,valuePaperSession,appendPaperObservation,readPaperSession,paperSessionStorageKey,paperDisplayValue} from "./paper-session";
const prior="2026-11-27T16:00:00.000Z";
const now=new Date("2026-11-30T17:20:00.000Z");
const q=(price:number,previousClose:number)=>({price,previousClose,changePercent:(price/previousClose-1)*100,asOf:"2026-11-30T17:19:30Z",previousCloseAsOf:"2026-11-27T05:00:00Z"});
const unwrap=<T,>(r:{ok:true;value:T}|{ok:false;error:string}):T=>{if(!r.ok)throw Error(r.error);return r.value;};
const init=()=>unwrap(createPortfolio(100000,prior));
const buy=(p:Portfolio,at:string,side:OrderInput["side"]="buy",priceCents=35000)=>unwrap(approveOrder(p,unwrap(proposeOrder(p,{symbol:"AAPL",sector:"Technology",side,quantity:0.4,priceCents,feeCents:0})),at));
describe("paper US session",()=>{
 it("updates equity and actual daily P/L for a position held before today's session",()=>{
   const p=buy(init(),prior);
   const value=valuePaperSession(p,{AAPL:q(360,350)},now);
   expect(value).toMatchObject({equityCents:100400,startingCents:100000,gainCents:400,dayBaseCents:100000,dayChangeCents:400,covered:1,total:1});
   expect(value.positions[0]).toMatchObject({symbol:"AAPL",priceCents:36000,valueCents:14400});
   expect(p.cashCents).toBe(86000);
 });
 it("does not count price movement before an intraday purchase as portfolio P/L",()=>{
   const p=buy(init(),"2026-11-30T16:00:00.000Z");
   const value=valuePaperSession(p,{AAPL:q(360,300)},now);
   expect(value.dayChangeCents).toBe(400);
   expect(value.dayBaseCents).toBe(100000);
   expect(value.dayReturnPercent).toBeCloseTo(0.4);
 });
 it("includes a sold opening position in the daily comparison",()=>{
   const opened=buy(init(),prior);
   const closed=buy(opened,"2026-11-30T16:30:00.000Z","sell",36000);
   expect(paperSessionSymbols(closed,now)).toEqual(["AAPL"]);
   expect(valuePaperSession(closed,{AAPL:q(361,350)},now)).toMatchObject({equityCents:100400,dayChangeCents:400});
   expect(valuePaperSession(closed,{},now).dayChangeCents).toBeNull();
 });
 it("withholds missing or expired values instead of substituting paper ledger marks",()=>{
   const p=buy(init(),prior);
   expect(valuePaperSession(p,{},now).equityCents).toBeNull();
   expect(valuePaperSession(p,{AAPL:{...q(360,350),asOf:"2026-11-30T16:00:00Z"}},now).equityCents).toBeNull();
   expect(valuePaperSession(p,{AAPL:q(360,350)},new Date("2026-11-30T21:15:00Z")).equityCents).toBeNull();
 });
 it("stores only actual session observations, replaces duplicates, preserves them across reloads and separates days/revisions",()=>{
   const p=buy(init(),prior);
   const first=valuePaperSession(p,{AAPL:q(360,350)},now);
   const h=appendPaperObservation(null,p,first,now);
   expect(h?.observations).toHaveLength(1);
   const again=appendPaperObservation(h,p,first,now);
   expect(again?.observations).toHaveLength(1);
   const nextTime=new Date("2026-11-30T17:21:00Z");
   const next=valuePaperSession(p,{AAPL:q(365,350)},nextTime);
   const nextHistory=appendPaperObservation(again,p,next,nextTime);
   expect(nextHistory?.observations.map(x=>x.equityCents)).toEqual([100400,100600]);
   const storage=new Map([[paperSessionStorageKey,JSON.stringify(nextHistory)]]);
   expect(readPaperSession(storage.get(paperSessionStorageKey)!,p,nextTime)).toEqual(nextHistory);
   expect(readPaperSession(storage.get(paperSessionStorageKey)!,p,new Date("2026-12-01T17:20:00Z"))).toBeNull();
   expect(appendPaperObservation(nextHistory,p,valuePaperSession(p,{},nextTime),nextTime)).toEqual(nextHistory);
 });
});

it("labels a cached value as last observed after the close and never uses a different ledger revision",()=>{
 const p=buy(init(),prior);
 const h=appendPaperObservation(null,p,valuePaperSession(p,{AAPL:q(360,350)},now),now);
 const closed=new Date("2026-11-30T21:15:00Z");
 const old=valuePaperSession(p,{},closed);
 expect(paperDisplayValue(old,h,p.events.length)).toMatchObject({kind:"last-observed",equityCents:100400,dayChangeCents:400,at:now.toISOString()});
 expect(paperDisplayValue(old,h,p.events.length+1)).toMatchObject({kind:"unavailable",equityCents:null});
});
