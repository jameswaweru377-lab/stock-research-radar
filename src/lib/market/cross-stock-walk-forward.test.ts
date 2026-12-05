import {describe,it,expect} from "vitest";
import {runCrossStockWalkForward} from "./cross-stock-walk-forward";
import type {ChartBar} from "./chart-intervals";
function dailyBars(count:number,offset=0):ChartBar[]{
 const bars:ChartBar[]=[];let close=100+offset;
 for(let i=0;i<count;i++){
  const open=close,delta=i%2===0?.1:-.06;close=open+delta;
  bars.push({timestamp:new Date(Date.UTC(2021,0,4+i,21)).toISOString(),open,high:Math.max(open,close)+.05,low:Math.min(open,close)-.05,close,volume:10000+i});
 }
 return bars;
}
describe("cross-stock walk-forward validation",()=>{
 it("tests multiple symbols over five chronological forward folds",()=>{
  const report=runCrossStockWalkForward({AAA:dailyBars(501),BBB:dailyBars(501,20),CCC:dailyBars(501,40)},{horizons:[5]});
  expect(report.status).toBe("ok");
  expect(report.symbolsTested).toBe(3);
  expect(report.folds).toBe(5);
  const trend=report.metrics.find(m=>m.strategy==="EMA + RSI trend"&&m.horizon===5)!;
  expect(trend.trades).toBeGreaterThan(0);
  expect(trend.symbolsWithTrades).toBeGreaterThan(0);
  expect(trend.positiveFoldPct).not.toBeNull();
  expect(trend.symbolBreakdown).toHaveLength(3);
 });
 it("reconciles combined-trade groups to the same holding-period results",()=>{
  const report=runCrossStockWalkForward({AAA:dailyBars(501),BBB:dailyBars(501,20),CCC:dailyBars(501,40)},{horizons:[5,30]});
  for(const metric of report.metrics.filter(row=>row.strategy==="Combined confluence")){
   expect(metric.trades).toBeGreaterThan(0);
   const groups=metric.confluenceBreakdown;
   for(const partition of [groups.slice(0,3),groups.slice(3,5),groups.slice(5,8),groups.slice(8)]){
    expect(partition.reduce((sum,row)=>sum+row.trades,0)).toBe(metric.trades);
    expect(partition.reduce((sum,row)=>sum+row.trades*(row.averageReturnPct??0),0)/metric.trades).toBeCloseTo(metric.expectancyPct!);
    expect(partition.reduce((sum,row)=>sum+row.trades*(row.matchedExcessPct??0),0)/metric.trades).toBeCloseTo(metric.expectancyPct!-metric.matchedBuyHoldAveragePct!);
   }
  }
 });
 it("excludes symbols with insufficient or unordered history",()=>{
  const bad=dailyBars(501);bad[100].timestamp=bad[99].timestamp;
  const report=runCrossStockWalkForward({AAA:dailyBars(501),BBB:dailyBars(100),CCC:bad},{horizons:[5]});
  expect(report.status).toBe("insufficient-data");
  expect(report.symbolsTested).toBe(1);
  expect(report.symbolsSkipped).toHaveLength(2);
 });
 it("excludes the newest possibly forming bar and applies execution friction",()=>{
  const histories={AAA:dailyBars(501),BBB:dailyBars(501,20),CCC:dailyBars(501,40)};
  const low=runCrossStockWalkForward(histories,{horizons:[5],costBpsPerSide:2});
  const high=runCrossStockWalkForward(histories,{horizons:[5],costBpsPerSide:20});
  const a=low.metrics.find(m=>m.strategy==="EMA + RSI trend")!,b=high.metrics.find(m=>m.strategy==="EMA + RSI trend")!;
  expect(low.barsPerSymbol).toBe(500);
  expect(a.trades).toBe(b.trades);
  expect(b.averageReturnPct!).toBeLessThan(a.averageReturnPct!);
 });
});
