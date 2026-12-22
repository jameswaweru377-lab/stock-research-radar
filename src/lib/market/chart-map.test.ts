import {describe,it,expect} from "vitest";
import type {ChartBar} from "./chart-intervals";
import {currentLevels,mapDate,mergeMapBars,previousLevels,relativeVolume,sessionVwap,visibleMapLevels,volumeBaseline} from "./chart-map";
const bar=(timestamp:string,price:number,volume=10,vwap=price):ChartBar=>({timestamp,open:price,close:price,low:price-1,high:price+1,volume,vwap});
describe("chart map context",()=>{
 it("anchors stock VWAP at 09:30 New York in winter and resets across sessions",()=>{
  const bars=[bar("2026-12-04T14:25:00Z",200),bar("2026-12-04T14:30:00Z",100,10),bar("2026-12-04T14:35:00Z",110,30),bar("2026-12-04T21:00:00Z",200)];
  expect(sessionVwap(bars,"2026-12-04").value).toBe(107.5);
  expect(sessionVwap([bar("2026-07-06T13:25:00Z",200),bar("2026-07-06T13:30:00Z",100)],"2026-07-06").value).toBe(100);
 });
 it("uses chart bars in preference to overlapping cached observations",()=>{
  expect(mergeMapBars([bar("2026-12-06T00:00:00Z",100)],[bar("2026-12-06T00:00:00.000Z",101)])).toHaveLength(1);
  expect(mergeMapBars([bar("2026-12-06T00:00:00Z",100)],[bar("2026-12-06T00:00:00.000Z",101)])[0].close).toBe(101);
 });
 it("uses only previous regular-session highs/lows and close, opening range after 15 minutes",()=>{
  const bars=[bar("2026-12-04T14:25:00Z",90),bar("2026-12-04T14:30:00Z",100),bar("2026-12-04T14:35:00Z",102),bar("2026-12-04T14:40:00Z",105),bar("2026-12-04T14:45:00Z",150),bar("2026-12-04T21:00:00Z",400)];
  expect(previousLevels(bars,"2026-12-04")).toEqual([{label:"Prev high",price:151},{label:"Prev low",price:99},{label:"Prev close",price:150}]);
  expect(currentLevels(bars,"2026-12-04",Date.parse("2026-12-04T14:44:00Z"),300000).map(l=>l.label)).toEqual(["Pre-mkt high","Pre-mkt low"]);
  expect(currentLevels(bars,"2026-12-04",Date.parse("2026-12-04T14:45:00Z"),300000)).toContainEqual({label:"Open range high",price:106});
 });
 it("compares the same cumulative five-minute time of the regular session over ten days only",()=>{
  const dates=["02","03","04","05","06","09","10","11","12","13"].map(d=>"2026-11-"+d); // ten weekdays
  const history=dates.flatMap(d=>[bar(d+"T14:30:00Z",100,10),bar(d+"T14:35:00Z",100,10),bar(d+"T14:40:00Z",100,500)]);
  const baseline=volumeBaseline(history,dates);
  const current=[bar("2026-11-30T14:30:00Z",100,24),bar("2026-11-30T14:35:00Z",100,24),bar("2026-11-30T14:40:00Z",100,999)];
  expect(relativeVolume(current,baseline,"2026-11-30",Date.parse("2026-11-30T14:40:00Z"))?.ratio).toBe(2.4);
  expect(volumeBaseline(history,dates.slice(0,9))).toEqual([]);
  expect(mapDate("2026-12-05T01:00:00Z")).toBe("2026-12-04");
 });
 it("matches ten complete prefixes and skips a half-day after its close",()=>{
  const full=["30","01","02","03","04","07","08","09","10","11"].map((day,i)=>(i===0?"2026-11-":"2026-12-")+day);
  const half="2026-11-27", date="2026-12-18";
  const curve=(day:string,n:number,v:number)=>Array.from({length:n},(_,i)=>
   bar(new Date(Date.parse(day+"T14:30:00Z")+i*300000).toISOString(),100,v));
  const history=[...full.flatMap(d=>curve(d,78,100)),...curve(half,42,50)];
  const through=Date.parse(date+"T21:00:00Z");
  const baseline=volumeBaseline(history,[half,...full]);
  expect(baseline[77]).toBe(7800);
  expect(volumeBaseline(history,[half,...full.slice(0,9)])[77]).toBeNull();
  expect(relativeVolume(curve(date,78,100),baseline,date,through)?.ratio).toBe(1);
  const missing=curve(date,78,100).filter((_,i)=>i!==10);
  expect(relativeVolume(missing,baseline,date,through)).toBeNull();
  const zero=curve(date,78,100);
  zero[10]={...zero[10],volume:0};
  expect(relativeVolume(zero,baseline,date,through)?.ratio).toBeCloseTo(7700/7800);
 });
 it("keeps nearest nonoverlapping visible labels and respects price tag",()=>{
  expect(visibleMapLevels([{label:"Prev high",price:50},{label:"Prev low",price:55},{label:"Prev close",price:81},{label:"Pre-mkt low",price:200}],0,p=>p,0,100)).toEqual([{label:"Prev high",price:50},{label:"Prev close",price:81}]);
 });
});

describe("opening-range completeness",()=>{
 const at=(minute:number,price=100)=>bar(new Date(Date.parse("2026-12-04T14:30:00Z")+minute*60_000).toISOString(),price);
 const labels=(minutes:number[],step:number,through=20)=>currentLevels(minutes.map(m=>at(m)),"2026-12-04",Date.parse("2026-12-04T14:30:00Z")+through*60_000,step*60_000).map(l=>l.label);
 const full=["Open range high","Open range low"];
 it("needs every interval of the first 15 minutes",()=>{
  expect(labels([0,5,10],5)).toEqual(full);
  expect(labels([...Array(15).keys()],1)).toEqual(full);
  expect(labels([0],15)).toEqual(full);
 });
 it("withholds a window with a gap, late start or duplicate",()=>{
  expect(labels([0],1)).toEqual([]);
  expect(labels([0,10],5)).toEqual([]);
  expect(labels([5,10],5)).toEqual([]);
  expect(labels([0,0,5],5)).toEqual([]);
 });
 it("publishes nothing before 09:45, from a bar outside the window or from bars wider than it",()=>{
  expect(labels([0,5,10],5,14)).toEqual([]);
  expect(labels([15],5)).toEqual([]);
  expect(labels([0],30,40)).toEqual([]);
 });
});
describe("single-feed opening evidence",()=>{
 const date="2026-12-18",start=Date.parse(date+"T14:30:00Z");
 const rows=Array.from({length:60},(_,i)=>({...bar(new Date(start+i*60000).toISOString(),100),high:101+i,low:99-i}));
 it("withholds partial, shifted, duplicated and future ranges, accepts complete 15 and 60",()=>{
  const range=(bars:ChartBar[],minutes:15|60=15,cut:number=minutes)=>currentLevels(bars,date,start+cut*60000,60000,minutes).map(x=>x.price);
  expect(range(rows.slice(0,1))).toEqual([]);
  expect(range([...rows,rows[1]])).toEqual([]);
  expect(range(rows.with(1,{...rows[1],timestamp:new Date(start+61000).toISOString()}))).toEqual([]);
  expect(range(rows)).toEqual([115,85]);
  expect(range(rows,60,59)).toEqual([]);
  expect(range(rows,60)).toEqual([160,40]);
 });
 it("anchors VWAP, rejects gaps, zero volume and duplicates, marks typical price",()=>{
  const v=(b:ChartBar[])=>sessionVwap(b,date,60000,start+120000);
  expect(v([rows[0],rows[2]]).value).toBeNull();
  expect(v([rows[0],rows[0],rows[1]]).value).toBeNull();
  expect(v([rows[0],{...rows[1],volume:0}]).value).toBeNull();
  expect(v([{...rows[0],vwap:undefined},rows[1]])).toMatchObject({approximate:true,value:100});
  expect(v([{...rows[0],vwap:99},{...rows[1],volume:30,vwap:101},rows[2]]).value).toBe(100.5);
 });
});
