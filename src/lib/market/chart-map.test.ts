import {describe,it,expect} from "vitest";
import type {ChartBar} from "./chart-intervals";
import {currentLevels,mapDate,mergeMapBars,previousLevels,relativeVolume,sessionVwap,visibleMapLevels,volumeBaseline} from "./chart-map";
const bar=(timestamp:string,price:number,volume=10,vwap=price):ChartBar=>({timestamp,open:price,close:price,low:price-1,high:price+1,volume,vwap});
describe("chart map context",()=>{
 it("anchors stock VWAP at 09:30 New York in winter and resets across sessions",()=>{
  const bars=[bar("2026-12-04T14:25:00Z",200),bar("2026-12-04T14:30:00Z",100,10),bar("2026-12-04T14:35:00Z",110,30),bar("2026-12-04T21:00:00Z",200)];
  expect(sessionVwap(bars,"2026-12-04",false).value).toBe(107.5);
  expect(sessionVwap([bar("2026-07-06T13:25:00Z",200),bar("2026-07-06T13:30:00Z",100)],"2026-07-06",false).value).toBe(100);
 });
 it("anchors crypto at UTC midnight, excludes zero-volume quote bars and flags approximations",()=>{
  const missing={...bar("2026-12-06T00:05:00Z",110),vwap:undefined};
  const result=sessionVwap([bar("2026-12-05T23:55:00Z",500),bar("2026-12-06T00:00:00Z",100),missing,bar("2026-12-06T00:10:00Z",900,0)],"2026-12-06",true);
  expect(result.value).toBe(105);expect(result.approximate).toBe(true);
 });
 it("uses chart bars in preference to overlapping cached observations",()=>{
  expect(mergeMapBars([bar("2026-12-06T00:00:00Z",100)],[bar("2026-12-06T00:00:00.000Z",101)])).toHaveLength(1);
  expect(mergeMapBars([bar("2026-12-06T00:00:00Z",100)],[bar("2026-12-06T00:00:00.000Z",101)])[0].close).toBe(101);
 });
 it("uses only previous regular-session highs/lows and close, opening range after 15 minutes",()=>{
  const bars=[bar("2026-12-04T14:25:00Z",90),bar("2026-12-04T14:30:00Z",100),bar("2026-12-04T14:35:00Z",102),bar("2026-12-04T14:40:00Z",105),bar("2026-12-04T14:45:00Z",150),bar("2026-12-04T21:00:00Z",400)];
  expect(previousLevels(bars,"2026-12-04",false)).toEqual([{label:"Prev high",price:151},{label:"Prev low",price:99},{label:"Prev close",price:150}]);
  expect(currentLevels(bars,"2026-12-04",false,Date.parse("2026-12-04T14:44:00Z"),300000).map(l=>l.label)).toEqual(["Pre-mkt high","Pre-mkt low"]);
  expect(currentLevels(bars,"2026-12-04",false,Date.parse("2026-12-04T14:45:00Z"),300000)).toContainEqual({label:"Open range high",price:106});
  expect(currentLevels(bars,"2026-12-04",true,Date.parse("2026-12-04T14:45:00Z"),300000)).toEqual([]);
 });
 it("compares the same cumulative five-minute time over ten UTC days only",()=>{
  const dates=Array.from({length:10},(_,i)=>"2026-11-"+String(20+i));
  const history=dates.flatMap(d=>[bar(d+"T00:00:00Z",100,10),bar(d+"T00:05:00Z",100,10),bar(d+"T00:10:00Z",100,500)]);
  const baseline=volumeBaseline(history,dates,true);
  const current=[bar("2026-11-30T00:00:00Z",100,24),bar("2026-11-30T00:05:00Z",100,24),bar("2026-11-30T00:10:00Z",100,999)];
  expect(relativeVolume(current,baseline,"2026-11-30",true,Date.parse("2026-11-30T00:10:00Z"))?.ratio).toBe(2.4);
  expect(volumeBaseline(history,dates.slice(0,9),true)).toEqual([]);
  expect(mapDate("2026-12-05T01:00:00Z",false)).toBe("2026-12-04");
 });
 it("keeps nearest nonoverlapping visible labels and respects price tag",()=>{
  expect(visibleMapLevels([{label:"Prev high",price:50},{label:"Prev low",price:55},{label:"Prev close",price:81},{label:"Pre-mkt low",price:200}],0,p=>p,0,100)).toEqual([{label:"Prev high",price:50},{label:"Prev close",price:81}]);
 });
});
