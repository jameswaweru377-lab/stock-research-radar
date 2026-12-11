import {describe,it,expect} from "vitest";
import {analyzeChart,candlePatternHistory} from "./chart-analysis";
import type {ChartBar} from "./chart-intervals";
describe("per-chart technical analysis",()=>{
 it("returns insufficient data instead of manufacturing a setup",()=>{
  expect(analyzeChart([])).toMatchObject({label:"WAIT",confidence:"insufficient",score:null});
 });
 it("uses completed bars and excludes the newest potentially forming candle",()=>{
  const bars:ChartBar[]=Array.from({length:42},(_,i)=>({timestamp:new Date(Date.UTC(2026,11,1,14,i)).toISOString(),open:100+i*.1,high:100+i*.1+.2,low:100+i*.1-.1,close:100+i*.1+.15,volume:100+i}));
  const result=analyzeChart(bars);
  expect(result.asOf).toBe(bars.at(-2)?.timestamp);
  expect(result.indicators.ema9).not.toBeNull();
  expect(result.indicators.ema20).not.toBeNull();
  expect(result.indicators.rsi14).not.toBeNull();
 });
 it("detects a neutral doji as descriptive evidence",()=>{
  const bars:ChartBar[]=Array.from({length:42},(_,i)=>({timestamp:new Date(Date.UTC(2026,11,1,14,i)).toISOString(),open:10,high:11,low:9,close:10,volume:100}));
  expect(analyzeChart(bars).events.some(event=>event.kind==="Doji"&&event.direction==="neutral")).toBe(true);
 });
 it("does not treat individual tick sizes as relative volume",()=>{
  const bars:ChartBar[]=Array.from({length:42},(_,i)=>({timestamp:new Date(Date.UTC(2026,11,1,14,i)).toISOString(),open:10+i*.01,high:10+i*.01+.1,low:10+i*.01-.05,close:10+i*.01+.08,volume:100}));
  expect(analyzeChart(bars,false).indicators.relativeVolume).toBeNull();
 });
 it("does not produce a directional signal from fewer than 25 bars",()=>{
  const bars:ChartBar[]=Array.from({length:20},(_,i)=>({timestamp:new Date(Date.UTC(2026,11,1,14,i)).toISOString(),open:10,high:11,low:9,close:10,volume:100}));
  expect(analyzeChart(bars)).toMatchObject({label:"WAIT",confidence:"insufficient",score:null});
 });
});

describe("candlestick pattern history",()=>{
 const bar=(i:number,open:number,high:number,low:number,close:number):ChartBar=>({timestamp:new Date(Date.UTC(2026,0,1+i)).toISOString(),open,high,low,close,volume:1000});
 it("finds patterns on every completed candle, not only the newest one",()=>{
  const bars=[bar(0,10,10.5,9.5,10.2),bar(1,10.2,11,9.2,10.21),bar(2,10.3,10.6,10,10.4),bar(3,10.4,11.2,10.3,10.41),bar(4,10.4,10.8,10.2,10.6),bar(5,10.6,10.9,10.4,10.7)];
  const found=candlePatternHistory(bars);
  expect(found.filter(e=>e.kind==="Doji").map(e=>e.timestamp)).toEqual([bars[1].timestamp,bars[3].timestamp]);
  expect(found.every(e=>e.timestamp!==bars[5].timestamp)).toBe(true);
 });
 it("matches the single-bar check on the latest completed candle",()=>{
  const bars=Array.from({length:40},(_,i)=>bar(i,100+i,101+i,99+i,100.5+i));
  const latest=analyzeChart(bars).events.filter(e=>["Doji","Hammer","Shooting Star","Bullish Engulfing","Bearish Engulfing","Morning Star","Evening Star"].includes(e.kind)).map(e=>e.kind);
  const history=candlePatternHistory(bars).filter(e=>e.timestamp===bars[38].timestamp).map(e=>e.kind);
  expect(history).toEqual(latest);
 });
});
