import { describe, expect, it } from "vitest";
import type { ChartBar } from "./chart-intervals";
import { defaultPortfolioSettings, simulateStrategyPortfolio } from "./strategy-portfolio";

const first = "2026-10-01T04:00:00Z";
const second = "2026-10-02T04:00:00Z";
const third = "2026-10-05T04:00:00Z";
const bar = (timestamp: string, open=100, low=99, high=101, close=100): ChartBar =>
 ({timestamp,open,low,high,close,volume:10_000});
const settings = {...defaultPortfolioSettings, halfSpreadBps:0, slippageBps:0, commissionBps:0};
const signal = (symbol: string) => ({symbol, entryAt:first, exitAt:third});

describe("cash-constrained portfolio simulation", () => {
 it("fills a gap below the stop at the next available open", () => {
  const data = new Map([["AAA", [bar(first),bar(second,80,77,81,79),bar(third)]]]);
  const report = simulateStrategyPortfolio(data, [signal("AAA")], first.slice(0,10), settings);
  expect(report.trades).toMatchObject([{symbol:"AAA",exitAt:second,reason:"gap stop",exitPrice:80,netPnl:-200}]);
  expect(report.finalEquity).toBe(9800);
  expect(report.maxDrawdownPct).toBe(2);
  expect(report.monthlyPnl).toEqual([{month:"2026-10",pnl:-200}]);
 });
 it("takes the stop when the target is also touched and applies costs to both fills", () => {
  const data = new Map([["AAA",[bar(first,100,90,120,117),bar(second),bar(third)]]]);
  const cost = {...settings, halfSpreadBps:10, slippageBps:10, commissionBps:10};
  const report = simulateStrategyPortfolio(data, [signal("AAA")], first.slice(0,10), cost);
  expect(report.trades).toMatchObject([{reason:"stop",entryPrice:100.2,exitPrice:94.81}]);
  expect(report.trades[0].netPnl).toBeLessThan(-50);
 });
 it("shares sector and total exposure caps and respects the maximum position count", () => {
  const data = new Map(["AAA","BBB","CCC","DDD"].map(symbol=>[symbol,[bar(first),bar(second),bar(third)]]));
  const limited = {...settings, maxPositions:2, maxSectorPct:10, maxExposurePct:15, sectors:{AAA:"tech",BBB:"tech",CCC:"finance",DDD:"industrial"}};
  const report = simulateStrategyPortfolio(data, ["DDD","CCC","BBB","AAA"].map(signal), first.slice(0,10), limited);
  expect(report.trades.map(trade=>[trade.symbol,trade.quantity])).toEqual([["AAA",10],["CCC",5]]);
  expect(report.equityCurve[0].exposurePct).toBe(15);
  expect(report.finalEquity).toBe(10_000);
 });
 it("carries the last mark on a missing session and keeps cash and equity reconciled", () => {
  const data = new Map([["AAA",[bar(first),bar(third,101,100,103,102)]],["BBB",[bar(first),bar(second),bar(third)]]]);
  const report = simulateStrategyPortfolio(data, [signal("AAA")], first.slice(0,10), settings);
  expect(report.equityCurve.map(point=>point.equity)).toEqual([10000,10000,10020]);
  expect(report.cash).toBe(report.finalEquity);
  expect(report.equityCurve.reduce((sum,point)=>sum+point.pnl,0)).toBe(20);
 });
});
it("flags a carried internal mark so a missing session cannot publish a flat day",()=>{
 const data=new Map([["AAA",[bar(first),bar(third)]],["BBB",[bar(first),bar(second),bar(third)]]]);
 expect(simulateStrategyPortfolio(data,[signal("AAA")],first.slice(0,10),settings).missingMarks).toEqual(["AAA 2026-10-02"]);
});
