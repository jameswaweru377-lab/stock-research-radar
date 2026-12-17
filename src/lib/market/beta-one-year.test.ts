import {describe,expect,it} from "vitest";
import {betaOneYear} from "./beta-one-year";
import type {DailyBar} from "./momentum-leaders";

const days=Array.from({length:300},(_,i)=>new Date(Date.UTC(2025,0,1)+i*86400000).toISOString());
const spyCloses=days.map((_,i)=>100*Math.exp(0.01*Math.sin(i*1.7)+0.0004*i));
const spy=new Map(days.map((t,i)=>[t.slice(0,10),spyCloses[i]]));
const bars=(closes:number[]):DailyBar[]=>closes.map((c,i)=>({t:days[i],o:c,h:c,l:c,c,v:1}));
// A stock whose daily return is k times SPY's has beta k.
const levered=(k:number)=>{const out=[50];for(let i=1;i<days.length;i++)out.push(out[i-1]*(1+k*(spyCloses[i]/spyCloses[i-1]-1)));return out;};

describe("one-year beta against SPY",()=>{
 it("recovers the multiple of the benchmark's daily moves",()=>{
  expect(betaOneYear(bars(levered(1.5)),spy)).toBeCloseTo(1.5,2);
  expect(betaOneYear(bars(levered(0.4)),spy)).toBeCloseTo(0.4,2);
 });
 it("needs about a year of shared trading days",()=>{
  expect(betaOneYear(bars(levered(1.5)).slice(-150),spy)).toBeNull();
 });
 it("joins on the trading day and skips days SPY lacks",()=>{
  const gappy=new Map([...spy].filter((_,i)=>i%10!==3));
  expect(betaOneYear(bars(levered(2)),gappy)).toBeCloseTo(2,1);
 });
});
