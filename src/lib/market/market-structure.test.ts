import {describe,expect,it} from "vitest";
import {findSwings,marketStructure} from "./market-structure";
import type {ChartBar} from "./chart-intervals";

const bar=(i:number,high:number,low:number,close=(high+low)/2):ChartBar=>({timestamp:new Date(Date.UTC(2026,0,1,14,30+i)).toISOString(),open:(high+low)/2,high,low,close,volume:100});
const series=(points:[number,number,number?][])=>points.map(([h,l,c],i)=>bar(i,h,l,c));

describe("market structure",()=>{
 it("confirms a swing only after enough later candles",()=>{
  const bars=series([[10,9],[11,10],[12,11],[15,14],[12,11],[11,10],[10,9]]);
  const swings=findSwings(bars,3);
  expect(swings).toEqual([expect.objectContaining({kind:"high",index:3,price:15,known:6})]);
  expect(findSwings(bars.slice(0,6),3)).toEqual([]);
 });
 it("marks a BoS when a later candle closes above the swing high, never before the swing is known",()=>{
  const bars=series([[10,9],[11,10],[12,11],[15,14],[12,11],[11,10],[10,9],[13,12],[16,15,15.5]]);
  const {drawings}=marketStructure(bars);
  expect(drawings).toEqual([expect.objectContaining({kind:"BOS",direction:"bullish",price:15,from:expect.objectContaining({index:3}),to:expect.objectContaining({index:8})})]);
 });
 it("marks a sweep when the wick goes through but the close stays inside",()=>{
  const bars=series([[10,9],[11,10],[12,11],[15,14],[12,11],[11,10],[10,9],[15.5,12,13],[15.8,12,13]]);
  const {drawings}=marketStructure(bars);
  expect(drawings).toEqual([expect.objectContaining({kind:"Sweep",direction:"bearish",price:15,to:expect.objectContaining({index:7})})]);
 });
 it("calls the first break against the trend a CHoCH",()=>{
  const bars=series([
   [10,9],[11,10],[12,11],[15,14],[12,11],[11,10],[10,9],   // swing high 15 at 3, swing low 9 at 6? (needs 3 right)
   [11,10],[12,11],[13,12],[16,15,15.5],                     // break up -> BOS
   [14,13],[13,12],[12,11],[11,10],[10,8,8.5],               // falls below swing low -> CHoCH
  ]);
  const {drawings}=marketStructure(bars);
  const kinds=drawings.filter(d=>d.kind!=="Sweep").map(d=>d.kind+":"+d.direction);
  expect(kinds[0]).toBe("BOS:bullish");
  expect(kinds).toContain("CHoCH:bearish");
 });
 it("does not change earlier drawings when a new candle arrives",()=>{
  const bars=series([[10,9],[11,10],[12,11],[15,14],[12,11],[11,10],[10,9],[13,12],[16,15,15.5],[17,16],[18,17]]);
  const a=marketStructure(bars.slice(0,9)).drawings,b=marketStructure(bars).drawings;
  expect(b.slice(0,a.length)).toEqual(a);
 });
 it("can break on the wick instead of the close",()=>{
  const bars=series([[10,9],[11,10],[12,11],[15,14],[12,11],[11,10],[10,9],[15.5,12,13]]);
  expect(marketStructure(bars,{breakBy:"wick"}).drawings[0]).toEqual(expect.objectContaining({kind:"BOS"}));
 });
});

import {liquidityHunts} from "./market-structure";
describe("liquidity hunt",()=>{
 // swing low 9 at index 5 (5 candles each side), known at index 10
 const base:[number,number,number?][]=[[14,13],[13,12],[12,11],[11,10],[10.5,9.5],[10,9],[10.5,9.6],[11,10],[11.5,10.5],[12,11],[12.5,11.5]];
 it("marks a sweep below a confirmed swing low that closes back above it on a later candle",()=>{
  const bars=series([...base,[12,8.5,8.8],[10,8.6,9.4]]);
  expect(liquidityHunts(bars)).toEqual([]); // original rule: the close back must be on the same candle
  const hunts=liquidityHunts(bars,{maxWait:3});
  expect(hunts).toEqual([expect.objectContaining({direction:"up",level:9,extreme:8.5,sweep:expect.objectContaining({index:11}),reclaim:expect.objectContaining({index:12})})]);
 });
 it("drops the setup if price does not reclaim within the wait window",()=>{
  const below:[number,number,number][]=Array.from({length:11},()=>[8.9,8,8.5]);
  const bars=series([...base,...below,[10,8.6,9.4]]);
  expect(liquidityHunts(bars,{maxWait:10})).toEqual([]);
 });
 it("never uses a swing before it is confirmed",()=>{
  const bars=series([...base.slice(0,8),[12,8.5,9.5]]);
  expect(liquidityHunts(bars)).toEqual([]);
 });
 it("matches the original same-candle rule",()=>{
  const bars=series([...base,[12,8.5,9.4]]);
  expect(liquidityHunts(bars)).toEqual([expect.objectContaining({direction:"up",level:9,sweep:expect.objectContaining({index:11}),reclaim:expect.objectContaining({index:11})})]);
 });
 it("marks only one hunt per swing",()=>{
  const bars=series([...base,[12,8.5,9.4],[12,8.4,9.5]]);
  expect(liquidityHunts(bars)).toHaveLength(1);
 });
});
