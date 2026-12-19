import {describe,expect,it} from "vitest";
import {cheapMetrics,cheapUniverse,orderCheap,type CheapRow} from "./cheap-stocks";
const bars=(n:number,close:(i:number)=>number,v=1_000_000)=>Array.from({length:n},(_,i)=>{const c=close(i);return {t:"2026-01-01",o:c,h:c*1.02,l:c*0.98,c,v};});
describe("cheap stocks",()=>{
 it("keeps cheap, liquid stocks and measures the distance from the 1-year low and high",()=>{
  const m=cheapMetrics(bars(120,i=>1+i*0.01))!;
  expect(m.last).toBeCloseTo(2.19);expect(m.yearLow).toBeCloseTo(0.98);expect(m.fromLow).toBeGreaterThan(1);expect(m.nearLow).toBe(false);
  expect(cheapMetrics(bars(120,i=>3-i*0.01))!.nearLow).toBe(true);
 });
 it("drops stocks over $5, too thin, or with too little history",()=>{
  expect(cheapMetrics(bars(120,()=>6))).toBeNull();
  expect(cheapMetrics(bars(120,()=>2,10_000))).toBeNull();
  expect(cheapMetrics(bars(30,()=>2))).toBeNull();
 });
 it("lists the ones nearest their low first",()=>{
  const row=(symbol:string,fromLow:number):CheapRow=>({symbol,name:symbol,price:2,change1d:0,yearLow:1,yearHigh:4,fromLow,fromHigh:-.5,dollarVolume:1e6,nearLow:fromLow<=.1});
  expect(orderCheap([row("B",.5),row("A",.02),row("C",.2)]).map(r=>r.symbol)).toEqual(["A","C","B"]);
 });
 it("picks cheap ordinary shares from the catalog, which the $5 momentum scan never sees",()=>{
  const row=(symbol:string,close:number,volume:number,name=symbol+" Inc",etf=false)=>({symbol,name,etf,session:{close,volume}});
  const picked=cheapUniverse([row("CHP",2,200_000),row("BIG",40,1e6),row("THN",2,10_000),row("FND",3,1e6,"Fund",true),row("WRT",1,1e6,"Some Corp Warrants"),row("ABCDEF",2,1e6)]).map(r=>r.symbol);
  expect(picked).toEqual(["CHP"]);
 });
});
