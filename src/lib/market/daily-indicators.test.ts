import {describe,it,expect} from "vitest";
import {dailyIndicators} from "./daily-indicators";
const bars=(n:number,step:number)=>Array.from({length:n},(_,i)=>{const c=100+i*step;return {timestamp:new Date(Date.UTC(2020,0,i+1)).toISOString(),open:c,high:c+1,low:c-1,close:c,volume:100}});
const v=(n:number,step:number,name:string)=>dailyIndicators(bars(n,step)).find(x=>x.name===name)?.value;
describe("daily technical indicators",()=>{
 it("handles insufficient history and flat data",()=>{
  expect(v(5,0,"SMA 200")).toBeNull();expect(v(14,0,"RSI (14)")).toBeNull();
  expect(v(27,0,"ADX (14)")).toBeNull();expect(v(28,0,"ADX (14)")).toBe(0);
  expect(v(200,0,"RSI (14)")).toBe(50);expect(v(200,0,"MACD histogram")).toBe(0);expect(v(200,0,"ATR (14)")).toBe(2);
 });
 it("matches constant-trend reference calculations",()=>{
  expect(v(60,1,"RSI (14)")).toBe(100);expect(v(60,-1,"RSI (14)")).toBe(0);
  expect(v(60,1,"SMA 5")).toBe(157);expect(v(60,1,"MACD (12,26)")).toBeCloseTo(7);
  expect(v(60,1,"ADX (14)")).toBeCloseTo(100);expect(v(60,-1,"ADX (14)")).toBeCloseTo(100);
 });
 it("measures relative volume against the previous 20 completed sessions",()=>{
  const data=bars(21,1).map((b,i)=>({...b,volume:i===20?200:100}));
  expect(dailyIndicators(data).find(x=>x.name==="Relative volume (20d)")?.value).toBe(2);
  expect(dailyIndicators(data.slice(0,20)).find(x=>x.name==="Relative volume (20d)")?.value).toBeNull();
 });
 it("rejects reversed and invalid bars",()=>{
  expect(dailyIndicators(bars(60,1).reverse()).every(x=>x.value===null)).toBe(true);
 });
});
