import {expect,it} from "vitest";
import {runChartBacktest} from "./chart-backtest";
import {runCrossStockWalkForward} from "./cross-stock-walk-forward";
import {signalCells} from "./forward-signals";
import type {FBar} from "./forward-test";

const sample=(exit:number)=>Array.from({length:301},(_,i)=>{
 const value=i===155?exit:100;
 return {timestamp:new Date(Date.UTC(2025,0,6+7*Math.floor(i/5)+i%5)).toISOString(),open:value,high:i===150?110:value,low:value,close:i===150?101:value,volume:100};
});
it.each([[80,0,20],[120,0,-20],[100,0,0],[80,6,19.9039423654],[80,15,19.7596394592]])("short exit %d with %d bps uses entry capital",(exit,cost,expected)=>{
 const a=sample(exit),options={costBpsPerSide:cost,horizons:[5] as const};
 const lab=runCrossStockWalkForward({AAA:a,BBB:a,CCC:a},options).metrics[1];
 const chart=runChartBacktest(a,options).metrics.find(m=>m.strategy==="Candlestick patterns"&&m.period==="full-history")!;
 expect(lab.trades).toBe(3);
 expect(lab.expectancyPct).toBeCloseTo(expected,8);
 expect(chart.averageReturnPct).toBeCloseTo(expected,8);
 if(cost===15){
  const rows=a.slice(0,156).map((b):FBar=>[b.timestamp.slice(0,10),b.open,b.high,b.low,b.close]);
  expect(signalCells(rows,rows[150][0],false)["Candlestick patterns"].closed.returnPct).toBeCloseTo(expected,8);
 }
});
it("reconciles two shorts to +20%, -20%, compounded -4% and drawdown 20%",()=>{
 const a=sample(80);a[180]={...a[150],timestamp:a[180].timestamp};a[185]={...sample(120)[155],timestamp:a[185].timestamp};
 const m=runCrossStockWalkForward({AAA:a,BBB:a,CCC:a},{costBpsPerSide:0,horizons:[5]}).metrics[1];
 expect(m.trades).toBe(6);
 expect(m.averageReturnPct).toBeCloseTo(0);
 expect(m.profitFactor).toBeCloseTo(1);
 expect(m.totalReturnPct).toBeCloseTo(-4);
 expect(m.maxDrawdownPct).toBeCloseTo(20);
});

import {modelTrade} from "./entry-notional";
it.each([0,-1,Infinity,NaN])("rejects unusable price %s",x=>{
 expect(modelTrade("long",100,x,0)).toBeNull();
 expect(modelTrade("short",x,100,0)).toBeNull();
});
it.each([-1,101,Infinity,NaN])("rejects bad friction %s",bps=>expect(modelTrade("short",100,80,bps)).toBeNull());
it("reconciles cash and percentage for both directions",()=>{
 for(const side of ["long","short"] as const)for(const x of [80,100,120])for(const cost of [0,6,15]){
  const trade=modelTrade(side,100,x,cost)!;
  const dollars=side==="long"?10000*x*(10000-cost)/(100*(10000+cost))-10000:10000-10000*x*(10000+cost)/(100*(10000-cost));
  expect(trade.pnl).toBeCloseTo(dollars,8);
  expect(trade.netReturnPct).toBeCloseTo(dollars/100,8);
 }
});
