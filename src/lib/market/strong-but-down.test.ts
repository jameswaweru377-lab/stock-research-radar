import {describe,expect,it} from "vitest";
import {dipMetrics,isStrong,orderStrongButDown,passesStrongButDown,strongButDownReason,strongDay,strongWindowReason,swingsOf,windowFalls,windowReturns,type StrongButDownRow} from "./strong-but-down";
import type {DailyBar} from "./momentum-leaders";

/** 260 daily bars rising to `peak`, then falling to `last` over the final `fall` bars. */
function bars(peak:number,last:number,fall=60):DailyBar[]{
 const out:DailyBar[]=[];const n=260;
 for(let i=0;i<n;i++){const c=i<n-fall?100+(peak-100)*i/(n-fall-1):peak+(last-peak)*(i-(n-fall-1))/fall;
  out.push({t:new Date(Date.UTC(2025,11,1)+i*86400000).toISOString(),o:c,h:c,l:c,c,v:1e6});}
 return out;
}
const good={profitable:true,netIncomeTtm:5e9,revenueGrowth:0.22,asOf:"CY2026Q3"};

describe("dipMetrics",()=>{
 it("measures the drop from the 1-year high and the 200-day average",()=>{
  const m=dipMetrics(bars(200,120))!;
  expect(m.yearHigh).toBe(200);expect(m.fromHigh).toBeCloseTo(-0.4,5);expect(m.last).toBeCloseTo(120,5);expect(m.last).toBeLessThan(m.sma200);
 });
 it("needs at least 200 usable bars",()=>{expect(dipMetrics(bars(200,120).slice(-150))).toBeNull();});
 it("ignores bars with missing prices",()=>{const b=bars(200,120);b[10]={...b[10],c:0};expect(dipMetrics(b)).not.toBeNull();});
});

describe("passesStrongButDown",()=>{
 const m=dipMetrics(bars(200,120))!;
 it("lists a big, profitable, growing, ranked company 15–60% below its high",()=>{expect(passesStrongButDown(m,2.9e12,good,81)).toBe(true);});
 it("skips companies under $10B or with unknown size",()=>{expect(passesStrongButDown(m,5e9,good,81)).toBe(false);expect(passesStrongButDown(m,undefined,good,81)).toBe(false);});
 it("skips losses, unknown profit and shrinking or unknown sales",()=>{
  expect(passesStrongButDown(m,2.9e12,{...good,profitable:false},81)).toBe(false);
  expect(passesStrongButDown(m,2.9e12,{...good,profitable:null},81)).toBe(false);
  expect(passesStrongButDown(m,2.9e12,{...good,revenueGrowth:-0.05},81)).toBe(false);
  expect(passesStrongButDown(m,2.9e12,{...good,revenueGrowth:null},81)).toBe(false);
 });
 it("skips companies without a Ranked score",()=>{expect(passesStrongButDown(m,2.9e12,good,null)).toBe(false);});
 it("skips small dips and collapses",()=>{
  expect(passesStrongButDown(dipMetrics(bars(200,180))!,2.9e12,good,81)).toBe(false);
  expect(passesStrongButDown(dipMetrics(bars(200,60))!,2.9e12,good,81)).toBe(false);
 });
 it("skips a stock still above its 200-day average",()=>{
  const sharp=dipMetrics(bars(200,165,3))!;
  expect(sharp.fromHigh).toBeLessThan(-0.15);expect(sharp.last).toBeGreaterThan(sharp.sma200);
  expect(passesStrongButDown(sharp,2.9e12,good,81)).toBe(false);
 });
});

it("labels price swings",()=>{expect(swingsOf(0.2)).toBe("calm");expect(swingsOf(0.4)).toBe("medium");expect(swingsOf(0.55)).toBe("big");});

it("orders by Ranked score, then the bigger drop",()=>{
 const row=(symbol:string,rankedScore:number,fromHigh:number)=>({symbol,rankedScore,fromHigh}) as StrongButDownRow;
 expect(orderStrongButDown([row("A",70,-0.2),row("B",90,-0.2),row("C",70,-0.4)]).map(r=>r.symbol)).toEqual(["B","C","A"]);
});

it("explains each stock in one plain line",()=>{
 expect(strongButDownReason({fromHigh:-0.38,quality:good,marketCap:2.9e12,swings:"big"})).toBe("38% below its 1-year high · profitable · latest quarter sales up 22% on a year earlier · worth $2.9T · big price swings");
});

describe("isStrong",()=>{
 const good={profitable:true,revenueGrowth:0.1} as never;
 it("needs size, profit, non-shrinking sales and a Ranked score, but no drop from the high",()=>{
  expect(isStrong(2e11,good,70)).toBe(true);
  expect(isStrong(5e9,good,70)).toBe(false);
  expect(isStrong(2e11,{profitable:false,revenueGrowth:0.1} as never,70)).toBe(false);
  expect(isStrong(2e11,{profitable:true,revenueGrowth:-0.1} as never,70)).toBe(false);
  expect(isStrong(2e11,good,null)).toBe(false);
 });
});

describe("window falls",()=>{
 const row=(symbol:string,d2:number|null,d5:number|null,m1:number|null)=>({symbol,name:symbol,price:10,marketCap:2e10,swings:"calm" as const,revenueGrowth:0.1,d2,d5,m1});
 it("computes 2, 5 and 21 session returns from closes and leaves short histories null",()=>{
  const closes=Array.from({length:30},(_,i)=>100+i);
  const r=windowReturns(closes);
  expect(r.d2).toBeCloseTo(129/127-1);expect(r.d5).toBeCloseTo(129/124-1);expect(r.m1).toBeCloseTo(129/108-1);
  expect(windowReturns([100,99,98])).toEqual({d2:98/100-1,d5:null,m1:null});
 });
 it("keeps only falls past each window's minimum, biggest first, and caps the list",()=>{
  const rows=[row("A",-0.02,null,null),row("B",-0.05,null,null),row("C",-0.04,null,null),row("D",null,-0.06,null)];
  expect(windowFalls(rows,"d2").map(r=>r.symbol)).toEqual(["B","C"]);
  expect(windowFalls(rows,"d5").map(r=>r.symbol)).toEqual(["D"]);
  expect(windowFalls(rows,"m1")).toEqual([]);
  expect(windowFalls(Array.from({length:9},(_,i)=>row("S"+i,-0.05-i/100,null,null)),"d2",5)).toHaveLength(5);
 });
 it("writes a plain reason line from held figures only",()=>{
  expect(strongWindowReason(row("A",-0.062,null,null),"d2")).toBe("6% down in 2 days · profitable · latest quarter sales up 10% on a year earlier · worth $20B · calm price swings");
 });
});

describe("strong day moves",()=>{
 const r=(symbol:string,percentChange:number)=>({symbol,name:symbol,price:10,percentChange});
 it("keeps the five biggest risers and fallers, and drops flat stocks",()=>{
  const day=strongDay([r("A",3),r("B",-4),r("C",0),r("D",1),r("E",-1),r("F",7),r("G",2),r("H",5),r("I",6),r("J",-9)]);
  expect(day.up.map(x=>x.symbol)).toEqual(["F","I","H","A","G"]);
  expect(day.down.map(x=>x.symbol)).toEqual(["J","B","E"]);
 });
});
