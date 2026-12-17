import {describe,expect,it} from "vitest";
import {buyAndHold,geminiDip,grokTrend,plainGrok,runAiStrategies,strategyMetrics} from "./ai-strategies";
import type {ChartBar} from "./chart-intervals";
// Constructed test data only; never real prices.
function bars(closes:number[],shape:(i:number,c:number)=>{o?:number;h?:number;l?:number}=()=>({})):ChartBar[]{
 const start=Date.UTC(2020,0,1);
 return closes.map((c,i)=>{const s=shape(i,c),o=s.o??c,h=s.h??Math.max(o,c)*1.005,l=s.l??Math.min(o,c)*0.995;
  return {timestamp:new Date(start+i*86_400_000).toISOString(),open:o,high:Math.max(h,o,c,l),low:Math.min(l,o,c,h),close:c,volume:1};});
}
const rise=(n:number,from=100,step=0.2)=>Array.from({length:n},(_,i)=>from+i*step);

describe("strategyMetrics",()=>{
 it("computes CAGR, drawdown and Calmar over a two-year path",()=>{
  const eq=[{date:"2020-01-01",equity:100},{date:"2020-07-01",equity:200},{date:"2020-10-01",equity:150},{date:"2022-01-01",equity:225}];
  const m=strategyMetrics(eq);
  expect(m.maxDrawdown).toBeCloseTo(0.25,6);
  expect(m.cagr).toBeCloseTo(2.25**(365.25/731)-1,6);
  expect(m.calmar).toBeCloseTo((m.cagr as number)/0.25,6);
 });
 it("withholds Calmar under a year or with no drawdown",()=>{
  expect(strategyMetrics([{date:"2020-01-01",equity:100},{date:"2020-06-01",equity:90}]).calmar).toBeNull();
  expect(strategyMetrics([{date:"2020-01-01",equity:100},{date:"2022-01-01",equity:110}]).calmar).toBeNull();
 });
});
describe("strategies",()=>{
 it("rejects short or invalid history",()=>{
  expect(()=>grokTrend(bars(rise(100)),15)).toThrow();
  const bad=bars(rise(300));bad[250]={...bad[250],close:-1};
  expect(()=>geminiDip(bad,15)).toThrow();
 });
 it("Grok sits out a crash that Buy and hold takes",()=>{
  const closes=[...rise(300),...rise(100,160,-0.8)];
  const b=bars(closes),g=grokTrend(b,0),h=buyAndHold("asset-hold","QQQ hold",b,0);
  expect(g.metrics.maxDrawdown).toBeLessThan(h.metrics.maxDrawdown);
  expect(g.trades).toBeGreaterThan(3);
 });
 it("Grok uses only past data: changing the last bar leaves earlier equity unchanged",()=>{
  const closes=rise(320),a=grokTrend(bars(closes),15);
  const changed=[...closes];changed[319]=1;
  const b=grokTrend(bars(changed),15);
  expect(b.equity.slice(0,-1)).toEqual(a.equity.slice(0,-1));
 });
 const flat=(i:number,c:number)=>({o:c,h:c*1.001,l:c*0.999});
 it("Gemini buys a bottom-fifth close at the next open and exits within two sessions",()=>{
  const b=bars(rise(260,100,0),flat);
  b[240]={...b[240],open:100,high:102,low:98,close:98.1};
  b[241]={...b[241],open:98.5,high:101.5,low:98.2,close:101};
  const r=geminiDip(b,0);
  expect(r.trades).toBe(2);
  expect(r.equity.at(-1)!.equity).toBeCloseTo(10_000*100/98.5,2);
 });
 it("Gemini stop-loss fills at the gap open when price opens below the stop",()=>{
  const b=bars(rise(260,100,0),flat);
  b[240]={...b[240],open:100,high:100.1,low:99.8,close:99.82};
  b[241]={...b[241],open:100,high:100.1,low:99.6,close:99.7};
  b[242]={...b[242],open:90,high:90.5,low:89,close:89.5};
  const r=geminiDip(b,0);
  expect(r.trades).toBe(2);
  expect(r.metrics.maxDrawdown).toBeCloseTo(0.1,2);
 });
});
describe("runAiStrategies",()=>{
 it("aligns the stock and SPY dates, labels results with the ticker and explains in plain words",()=>{
  const q=bars(rise(500,100,0.3)),s=bars(rise(500,100,0.1)).slice(10);
  const r=runAiStrategies(q,s,"NVDA");
  expect(r.results.map(x=>x.id)).toEqual(["grok-trend","gemini-dip","asset-hold","spy-hold"]);
  expect(r.results.map(x=>x.label)).toEqual(["Grok trend (NVDA)","Gemini buy-the-dip (NVDA)","NVDA hold","SPY hold"]);
  expect(r.results.every(x=>x.equity.length===r.results[0].equity.length)).toBe(true);
  expect(r.verdicts).toHaveLength(2);
  expect(r.plain).toContain("NVDA");
 });
 it("describes a smaller fall and lower return in plain words",()=>{
  const r=(totalReturn:number,maxDrawdown:number)=>({id:"grok-trend",label:"",trades:1,equity:[],metrics:{totalReturn,cagr:null,maxDrawdown,calmar:null}}) as never;
  const text=plainGrok("XYZ",r(0.5,0.1),r(1.2,0.3));
  expect(text).toContain("Its worst fall was smaller (10% vs 30%)");
  expect(text).toContain("but it made less money than just holding XYZ (50% vs 120%)");
  expect(plainGrok("XYZ",r(2,0.4),r(1,0.3))).toContain("not smaller");
 });
 it("rejects a stock with too little history",()=>{
  expect(()=>runAiStrategies(bars(rise(100)),bars(rise(500)),"NEW")).toThrow();
 });
});
