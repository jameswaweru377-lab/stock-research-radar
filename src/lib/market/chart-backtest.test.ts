import {describe,it,expect} from "vitest";
import {runChartBacktest} from "./chart-backtest";
import type {ChartBar} from "./chart-intervals";
function risingBars(count:number):ChartBar[]{
 const bars:ChartBar[]=[];let close=100;
 for(let i=0;i<count;i++){
  const open=close,delta=i%2===0?.1:-.06;close=open+delta;
  bars.push({timestamp:new Date(Date.UTC(2026,0,2,14,i)).toISOString(),open,high:Math.max(open,close)+.05,low:Math.min(open,close)-.05,close,volume:1000});
 }
 return bars;
}
describe("chronological chart backtesting",()=>{
 it("excludes the newest potentially forming bar and requires sufficient history",()=>{
  expect(runChartBacktest(risingBars(50)).status).toBe("insufficient-data");
  const report=runChartBacktest(risingBars(260),{horizons:[5]});
  expect(report.status).toBe("ok");
  expect(report.bars).toBe(259);
  expect(report.lastBar).toBe(risingBars(260)[258].timestamp);
 });
 it("separates the held-out final 30 percent from the first 70 percent",()=>{
  const bars=risingBars(260),report=runChartBacktest(bars,{horizons:[5]});
  const full=report.metrics.find(m=>m.strategy==="EMA + RSI trend"&&m.period==="full-history");
  const test=report.metrics.find(m=>m.strategy==="EMA + RSI trend"&&m.period==="out-of-sample");
  expect(full).toBeDefined();expect(test).toBeDefined();
  expect(full!.trades).toBeGreaterThan(0);
  expect(test!.trades).toBeGreaterThan(0);
  expect(Date.parse(test!.firstTrade!.signalAt)).toBeGreaterThanOrEqual(Date.parse(report.outOfSampleStartsAt!));
  expect(Date.parse(test!.firstTrade!.signalAt)).toBeLessThan(Date.parse(test!.firstTrade!.entryAt));
  expect(Date.parse(test!.firstTrade!.entryAt)).toBeLessThan(Date.parse(test!.firstTrade!.exitAt));
  expect(Date.parse(test!.firstTrade!.exitAt)-Date.parse(test!.firstTrade!.entryAt)).toBe(4*60_000);
 });
 it("applies higher execution friction without changing signal count",()=>{
  const bars=risingBars(260);
  const low=runChartBacktest(bars,{horizons:[5],costBpsPerSide:2}).metrics.find(m=>m.strategy==="EMA + RSI trend"&&m.period==="out-of-sample")!;
  const high=runChartBacktest(bars,{horizons:[5],costBpsPerSide:20}).metrics.find(m=>m.strategy==="EMA + RSI trend"&&m.period==="out-of-sample")!;
  expect(low.trades).toBe(high.trades);
  expect(high.averageReturnPct!).toBeLessThan(low.averageReturnPct!);
 });
 it("rejects unordered or malformed OHLCV history",()=>{
  const bars=risingBars(260);bars[80].timestamp=bars[79].timestamp;
  expect(runChartBacktest(bars).status).toBe("insufficient-data");
 });
});

it("does not truncate the five-bar horizon when longer horizons are requested",()=>{
 const bars=risingBars(260);
 const select=(horizons:readonly (5|15|30)[])=>runChartBacktest(bars,{horizons}).metrics.filter(m=>m.horizon===5);
 expect(select([5,15,30])).toEqual(select([5]));
});
it("measures short returns against the entry price",()=>{
 const bars=risingBars(260).map(b=>({...b,open:200-b.open,close:200-b.close,high:200-b.low,low:200-b.high}));
 const trade=runChartBacktest(bars,{horizons:[5]}).metrics.find(m=>m.strategy==="EMA + RSI trend"&&m.period==="full-history")!.firstTrade!;
 expect(trade.direction).toBe("short");
 expect(trade.netReturnPct).toBeCloseTo((trade.entryPrice-trade.exitPrice)/trade.entryPrice*100,10);
});
