import {afterEach,describe,expect,it,vi} from "vitest";
import {stockBarSession,stockBarDate,extendedBar,sessionBands,sessionLineRuns} from "./stock-chart-session";
import {extendedHoursWindow,extendedObservation,filterExtendedBars} from "./extended-hours";
import {historyPageBounds,mergeHistoryBars,nextHistoryCursor} from "./chart-history-page";
import {futureChartWindow,latestChartViewport,moveFutureChartWindow} from "./chart-viewport";
import {freshChartQuote} from "./chart-quote-info";
import {fetchHistoryPage} from "./chart-history-page.server";
import {readExtendedHours} from "./extended-hours.server";
import type {ChartBar} from "./chart-intervals";
vi.mock("next/cache",()=>({unstable_cache:(fn:unknown)=>fn}));
afterEach(()=>vi.unstubAllEnvs());
const friday="2026-12-04",now=Date.parse("2026-12-06T12:00:00Z");
const bar=(timestamp:string,close=12.15,volume=10):ChartBar=>({timestamp,open:close,high:close,low:close,close,volume});
const provider=(b:ChartBar)=>({t:b.timestamp,o:b.open,h:b.high,l:b.low,c:b.close,v:b.volume});
const stockBars=[bar(friday+"T13:00:00Z"),bar(friday+"T14:30:00Z"),bar(friday+"T20:59:00Z"),bar(friday+"T21:10:00Z",11.18),bar("2026-12-05T00:59:00Z",11.18)];
describe("stock session display",()=>{
 it("uses exchange-local dates, DST, holidays and shortened sessions",()=>{
  expect(stockBars.map(b=>stockBarSession(b.timestamp))).toEqual(["pre-market","regular","regular","after-hours","after-hours"]);
  expect(stockBarDate(stockBars[4].timestamp)).toBe(friday);
  expect(stockBarSession("2026-07-07T13:30:00Z")).toBe("regular");
  expect(stockBarSession("2026-11-27T18:00:00Z")).toBe("after-hours");
  expect(stockBarSession("2026-12-25T15:00:00Z")).toBe("closed");
 });
 it("marks only stock intraday observations and splits lines and shading",()=>{
  const extended=(b:ChartBar)=>extendedBar(b,"1m",true);
  expect(sessionBands(stockBars,extended)).toEqual([{start:0,end:1},{start:3,end:5}]);
  expect(sessionLineRuns(stockBars,extended)).toEqual([{start:0,end:2,extended:true},{start:1,end:3,extended:false},{start:2,end:5,extended:true}]);
  expect(extendedBar(stockBars[0],"1d",true)).toBe(false);
  expect(extendedBar(stockBars[0],"1m",false)).toBe(false);
 });
 it("retains Friday after-hours through the closed weekend and reads Monday pre-market after delay",()=>{
  const window=extendedHoursWindow(friday,new Date(now))!;
  expect(window.end).toBe("2026-12-05T02:00:00.000Z");
  expect(extendedObservation(stockBars,friday,null)).toMatchObject({phase:"after-hours",price:11.18,session:friday});
  const monday=extendedHoursWindow(friday,new Date("2026-12-07T10:05:00Z"))!;
  expect(monday.premarket).toBe("2026-12-07");
  expect(extendedHoursWindow(friday,new Date("2026-12-07T18:00:00Z"))?.end).toBe("2026-12-07T14:29:59.999Z");
  expect(monday.end).toBe("2026-12-07T09:49:59.999Z");
  const pre=bar("2026-12-07T09:40:00Z",11.4);
  expect(extendedObservation(filterExtendedBars([...stockBars,pre],friday,monday.premarket),friday,monday.premarket)).toMatchObject({phase:"pre-market",price:11.4});
  expect(extendedHoursWindow("2026-12-03",new Date(now))).toBeNull();
 });
 it("uses only one bounded SIP request and rejects zero-volume observations",async()=>{
  vi.stubEnv("ALPACA_API_KEY","key");vi.stubEnv("ALPACA_API_SECRET","secret");
  const fetcher=vi.fn(async(url:URL)=>{expect(url.hostname).toBe("data.alpaca.markets");return Response.json({bars:[...stockBars,bar("2026-12-05T00:59:30Z",99,0)].map(provider)});});
  const result=await readExtendedHours("CCTG",extendedHoursWindow(friday,new Date(now))!,fetcher as typeof fetch);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const url=fetcher.mock.calls[0][0];
  expect(url.pathname).toBe("/v2/stocks/CCTG/bars");
  expect(url.searchParams.get("feed")).toBe("sip");
  expect(url.searchParams.get("limit")).toBe("2000");
  expect(result.observation?.price).toBe(11.18);
 });
});
describe("bounded history",()=>{
 it("uses exclusive cursors, safe interval bounds, and limits delayed stock bars",()=>{
  const bounds=historyPageBounds("CCTG","1m","2026-12-04T21:10:00Z",now)!;
  expect(bounds.end).toBe("2026-12-04T21:09:59.999Z");
  expect(historyPageBounds("CCTG","1m",new Date(now).toISOString(),now)?.end).toBe("2026-12-06T11:44:59.999Z");
  expect(historyPageBounds("CCTG","1s",friday,now)).toBeNull();
  expect(historyPageBounds("CCTG","1m","2015-12-01",now)).toBeNull();
  expect(historyPageBounds("BTC/USD","1m",friday,now)?.timeframe).toBe("1Min");
  expect(nextHistoryCursor([],bounds.start,false)).toBe(bounds.start);
  expect(mergeHistoryBars([stockBars[0],stockBars[1]],[{...stockBars[1],close:12.3},stockBars[2]]).map(b=>b.close)).toEqual([12.15,12.3,12.15]);
 });
 it("returns only the selected symbol, one descending provider page, and an exclusive next cursor",async()=>{
  vi.stubEnv("ALPACA_API_KEY","key");vi.stubEnv("ALPACA_API_SECRET","secret");
  const fetcher=vi.fn(async(url:URL)=>{expect(url.hostname).toBe("data.alpaca.markets");return Response.json({bars:stockBars.slice(0,3).reverse().map(provider),next_page_token:"older"});});
  const page=await fetchHistoryPage("CCTG","1m","split","2026-12-04T21:10:00Z",fetcher as typeof fetch,now);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0].searchParams.toString()).toContain("sort=desc&limit=500&feed=sip");
  expect(page.bars).toEqual(stockBars.slice(0,3));
  expect(page.nextBefore).toBe(stockBars[0].timestamp);
  const empty=vi.fn(async()=>Response.json({bars:{}}));
  expect((await fetchHistoryPage("BTC/USD","1m","split",friday,empty,now)).bars).toEqual([]);
  await expect(fetchHistoryPage("CCTG","1m","split",friday,async()=>new Response(null,{status:429}),now)).rejects.toMatchObject({status:429});
 });
});
describe("viewport and quote information",()=>{
 it("allows entirely blank future cells and preserves anchors as history is prepended",()=>{
  const future=moveFutureChartWindow(stockBars,latestChartViewport,4,2,true);
  const w=futureChartWindow(stockBars,future,4);
  expect(w.trailingBlank).toBe(2);expect(w.bars).toEqual(stockBars.slice(-2));
  const older=bar("2026-12-03T15:00:00Z"),incoming=bar("2026-12-07T09:40:00Z");
  expect(futureChartWindow([older,...stockBars],future,4).bars).toEqual(w.bars);
  expect(futureChartWindow([...stockBars,incoming],future,4).trailingBlank).toBe(1);
  expect(futureChartWindow(stockBars,moveFutureChartWindow(stockBars,future,4,20,true),4).bars).toEqual([]);
  expect(moveFutureChartWindow(stockBars,future,4,-2,true)).toEqual(latestChartViewport);
  expect(moveFutureChartWindow(stockBars,latestChartViewport,4,20,false)).toEqual(latestChartViewport);
 });
 it("hides stale, crossed, zero, or future bid/ask values",()=>{
  const q={bid:46792,ask:46793,asOf:new Date(now).toISOString(),source:"Alpaca"};
  expect(freshChartQuote(q,now+15000)).toBe(true);
  expect(freshChartQuote(q,now+15001)).toBe(false);
  expect(freshChartQuote({...q,ask:46791},now)).toBe(false);
  expect(freshChartQuote({...q,bid:0},now)).toBe(false);
  expect(freshChartQuote(q,now-2001)).toBe(false);
 });
});
