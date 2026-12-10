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
