import {describe,expect,it} from "vitest";
import {meanT,oneWayCost,scanSymbol,summarize,verdict,type Bar,type Baseline} from "./spikes";

/** Trading days from 2024-01-01 (weekdays only), with closes from a list; volume sets traded value. */
function series(closes:number[],volume=100_000,start="2024-01-01"):Bar[]{
 const out:Bar[]=[];let d=new Date(start+"T00:00:00Z");
 for(const c of closes){while(d.getUTCDay()===0||d.getUTCDay()===6)d=new Date(d.valueOf()+86400000);
  out.push({t:d.toISOString(),o:c,h:c,l:c,c,v:volume});d=new Date(d.valueOf()+86400000);}
 return out;
}

describe("small-stock jump test",()=>{
 it("finds a 20%+ jump on a small stock and measures what came next",()=>{
  const closes=[...Array(25).fill(2),2.6,2.4,2.4,2.4,2.4,2.2,...Array(20).fill(2.2)];
  const bars=series(closes,600_000); // jump day: 2.6 × 600k = $1.56M traded; 20-day average $1.2M
  const base:Baseline=new Map();
  const ev=scanSymbol("ESYN",bars,base);
  expect(ev).toHaveLength(1);
  expect(ev[0].jump).toBeCloseTo(0.3,10);
  expect(ev[0].r1).toBeCloseTo(2.4/2.6-1,10);
  expect(ev[0].r5).toBeCloseTo(2.2/2.6-1,10);
  expect(ev[0].drop20).toBeCloseTo(0,10);
  expect(ev[0].cost).toBeCloseTo(2*(0.006+0.001),10);
  // Every other eligible day feeds the baseline, the jump day does not.
  expect(base.has(ev[0].day)).toBe(false);
  expect(base.size).toBeGreaterThan(20);
 });
 it("ignores jumps that are too small, too cheap, too thinly traded on the day, or in large stocks",()=>{
  const base:Baseline=new Map();
  expect(scanSymbol("A",series([...Array(25).fill(2),2.3],600_000),base)).toEqual([]);              // +15%
  expect(scanSymbol("B",series([...Array(25).fill(0.5),0.8],5_000_000),base)).toEqual([]);          // under $1
  expect(scanSymbol("C",series([...Array(25).fill(2),2.6],100_000),base)).toEqual([]);              // $260k traded
  expect(scanSymbol("D",series([...Array(25).fill(50),61],1_000_000),base)).toEqual([]);            // $50M a day: not small
 });
 it("does not join two price series across a long gap (reused ticker or long halt)",()=>{
  const first=series(Array(25).fill(2),600_000,"2024-01-01"),second=series([2.8,2.8],600_000,"2024-06-03");
  expect(scanSymbol("X",[...first,...second],new Map())).toEqual([]);
 });
 it("averages within a day before across days, nets costs, and reaches a verdict",()=>{
  const ev=(day:string,r1:number)=>({symbol:"S"+r1,day,jump:0.3,prevClose:2,close:2.6,dollars:2e6,avgDollars20:1e6,drop20:null,r1,r5:null,r20:null,open1:null,open5:null,cost:0.014});
  const base:Baseline=new Map([["2024-01-02",{n:10,r1:0.0,r5:0,r20:0,n5:0,n20:0}],["2024-01-03",{n:10,r1:0.1,r5:0,r20:0,n5:0,n20:0}],["2024-01-04",{n:10,r1:0,r5:0,r20:0,n5:0,n20:0}]]);
  const s=summarize([ev("2024-01-02",-0.10),ev("2024-01-02",-0.30),ev("2024-01-03",-0.05),ev("2024-01-04",-0.08)],base,"2024-01-01","2024-12-31");
  expect(s.events).toBe(4);expect(s.days).toBe(3);
  expect(s.r1Excess.mean).toBeCloseTo((-0.2-0.06-0.08)/3,10);
  expect(s.r1ExcessNet.mean).toBeCloseTo((-0.2-0.06-0.08)/3-0.014,10);
  expect(s.shareDownNextDay).toBe(1);
  const strongDown={...s,r1Excess:{n:300,mean:-0.03,t:-5}},forwardDown={...s,r1Excess:{n:40,mean:-0.02,t:-1}};
  expect(verdict(strongDown,forwardDown)).toBe("Falls back");
  expect(verdict({...s,r1ExcessNet:{n:300,mean:0.02,t:3}},{...s,r1ExcessNet:{n:40,mean:0.01,t:1}})).toBe("Keeps rising");
  expect(verdict({...s,r1Excess:{n:300,mean:-0.01,t:-1.5}},forwardDown)).toBe("No reliable pattern");
 });
 it("has the costs and statistics of the earlier tests",()=>{
  expect(oneWayCost(150e6)).toBeCloseTo(0.0015,10);expect(oneWayCost(1e6)).toBeCloseTo(0.007,10);
  const t=meanT([0.01,0.02,0.015,0.012,0.018]);expect(t.mean).toBeCloseTo(0.015,10);expect(t.t!).toBeGreaterThan(5);
 });
});
