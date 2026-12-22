import {describe,expect,it} from "vitest";
import {classifyStrongRising,isGrowingBusiness,orderStrongRising,profitGrowth,strongRisingMetrics,strongRisingReason,type StrongRisingCandidate} from "./strong-rising";
import type {MomentumQuality} from "./momentum-leaders";

const bars=(closes:number[])=>closes.map((c,i)=>({t:new Date(Date.UTC(2025,0,1)+i*86400000).toISOString(),o:c,h:c,l:c,c,v:1e6}));
/** 260 sessions climbing 0.2% a day. */
const climbing=()=>Array.from({length:260},(_,i)=>10*1.002**i);
const good:MomentumQuality={profitable:true,netIncomeTtm:120,netIncomePrevTtm:100,revenueGrowth:0.2,asOf:"CY2026Q3"};

describe("strong and rising",()=>{
 it("measures gains on every timeframe from daily closes",()=>{
  const m=strongRisingMetrics(bars(climbing()))!;
  expect(m.r1).toBeCloseTo(1.002**21-1);expect(m.r12).toBeCloseTo(1.002**252-1);
  expect(m.fromHigh).toBe(0);expect(m.last).toBeGreaterThan(m.sma200);expect(m.biggestDrop).toBe(0);
  expect(strongRisingMetrics(bars(climbing().slice(0,200)))).toBeNull();
 });
 it("needs a rise on every timeframe and a growing business",()=>{
  const m=strongRisingMetrics(bars(climbing()));
  expect(classifyStrongRising(m,good,1e9)).toBe("main");
  expect(classifyStrongRising(m,good,1e8)).toBe("tiny");
  expect(classifyStrongRising(m,good,null)).toBeNull();
  const fellLastMonth=climbing();for(let i=239;i<260;i++)fellLastMonth[i]=fellLastMonth[238]*0.99;
  expect(classifyStrongRising(strongRisingMetrics(bars(fellLastMonth)),good,1e9)).toBeNull();
 });
 it("checks profit and sales",()=>{
  expect(isGrowingBusiness(good)).toBe(true);
  expect(isGrowingBusiness({...good,netIncomeTtm:90})).toBe(false);
  expect(isGrowingBusiness({...good,revenueGrowth:0.05})).toBe(false);
  expect(isGrowingBusiness({...good,netIncomePrevTtm:undefined})).toBe(false);
  expect(isGrowingBusiness({...good,netIncomeTtm:-1,netIncomePrevTtm:-5})).toBe(false);
 });
 it("caps profit growth",()=>{
  expect(profitGrowth(150,100)).toBeCloseTo(0.5);expect(profitGrowth(5,-10)).toBe(10);expect(profitGrowth(5,null)).toBeNull();
 });
 it("orders by gains and growth with a 0-100 score",()=>{
  const row=(symbol:string,x:number):StrongRisingCandidate=>({symbol,name:symbol,sector:null,price:10,change1d:0,marketCap:1e9,r1:x,r3:x,r6:x,r12:x,fromHigh:0,biggestDrop:-0.1,revenueGrowth:x,profitGrowth:x,sparkline:[]});
  const out=orderStrongRising([row("A",0.1),row("B",0.5),row("C",0.3)]);
  expect(out.map(r=>r.symbol)).toEqual(["B","C","A"]);expect(out.map(r=>r.score)).toEqual([100,50,0]);
  expect(strongRisingReason({r12:0.6,revenueGrowth:0.25,profitGrowth:10})).toBe("Up 60% in a year, latest quarter sales up 25% on a year earlier, profit turned positive or jumped");
 });
});

it("orders distinct composite ranks that display as the same score, and sorts true ties by ticker",()=>{
 const row=(symbol:string,x:number):StrongRisingCandidate=>({symbol,name:symbol,sector:null,price:10,change1d:0,marketCap:1e9,r1:x,r3:x,r6:x,r12:x,fromHigh:0,biggestDrop:0,revenueGrowth:x,profitGrowth:x,sparkline:[]});
 const input=Array.from({length:301},(_,i)=>row("S"+String(i).padStart(3,"0"),i));
 const out=orderStrongRising([...input,row("B",150.1),row("Z",150.2),row("A",150.1)]);
 const middle=out.filter(r=>["A","B","Z"].includes(r.symbol));
 expect(middle.map(r=>r.score)).toEqual([50,50,50]);
 expect(middle.map(r=>r.symbol)).toEqual(["Z","A","B"]);
});
