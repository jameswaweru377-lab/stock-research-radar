import { describe, expect, it, vi } from "vitest";
import { getTopMoverPaperFeed } from "./alpaca-paper-momentum.server";
import type { MarketMoversResult } from "./alpaca-movers";

const now=new Date("2026-12-03T14:55:10Z");
const env={ALPACA_API_KEY:"fixture-key",ALPACA_API_SECRET:"fixture-secret"};
const iso=(ts:number)=>new Date(ts).toISOString();
function market():MarketMoversResult{
 return {status:"ok",source:"IEX snapshots across active US common-stock universe",feed:"IEX",session:"regular",sessionDate:"2026-12-03",
  lastUpdated:iso(now.valueOf()),checkedAt:iso(now.valueOf()),reason:null,losers:[],
  coverage:{activeUsEquityAssets:100,eligibleCommonStocks:20,returnedSnapshots:20,freshTrades:20,staleOrInvalid:0,missingSnapshots:0,excludedAssets:80,splitAdjustedStocks:1,corporateActionsVerified:true},
  gainers:Array.from({length:30},(_,i)=>({symbol:"ST"+i,name:"Fixture "+i,exchange:"NYSE",price:10,change:1,percentChange:30-i,volume:1000,turnover:10000,splitAdjusted:i===1}))};
}
function fetchFixture(input:RequestInfo|URL){
 const url=new URL(String(input)),symbols=url.searchParams.get("symbols")!.split(",");
 expect(url.searchParams.get("feed")).toBe("iex");
 expect(symbols.length).toBeLessThanOrEqual(25);
 if(url.pathname.endsWith("/snapshots")){
  return Promise.resolve(Response.json(Object.fromEntries(symbols.map((s,i)=>[s,{latestTrade:{p:10,t:i===2?"2026-12-03T14:31:00Z":iso(now.valueOf())},latestQuote:{bp:9.99,ap:10.01,t:iso(now.valueOf())}}]))));
 }
 const start=Date.parse(url.searchParams.get("start")!),end=Date.parse(url.searchParams.get("end")!);
 const bars=Object.fromEntries(symbols.map(s=>[s,Array.from({length:Math.floor((end-start)/60000)},(_,i)=>({t:iso(start+i*60000),o:9.99,h:10.02,l:9.98,c:10,v:100}))]));
 return Promise.resolve(Response.json({bars,next_page_token:null}));
}
describe("bounded top mover paper feed",()=>{
 it("takes the actual top 25 from the consolidated Market Movers result",async()=>{
  const mover=vi.fn().mockResolvedValue(market());
  const fetcher=vi.fn(fetchFixture);
  const r=await getTopMoverPaperFeed({now,env,fetcher,getMovers:mover});
  expect(r.status).toBe("ready");
  expect(r.rows).toHaveLength(25);
  expect(r.rows.map(x=>x.symbol)).toEqual(Array.from({length:25},(_,i)=>"ST"+i));
  expect(r.rows[0].features?.closedAt).toBe("2026-12-03T14:55:00.000Z");
  expect(r.rows[0].trade?.price).toBe(10);
  expect(r.rows[1].reason).toMatch(/split/i);
  expect(r.rows.find(row=>row.symbol==="ST10")?.trade).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(r.feed).toBe("IEX");
 });
 it("uses the verified common-stock ranking, not the raw warrants list, even when signal inputs fail",async()=>{
  const source=market();source.feed="SIP";source.source="Alpaca consolidated SIP market-movers screener";
  source.lastUpdated="2026-12-03T14:54:00.000Z";
  source.coverage.corporateActionsVerified=false;
  source.gainers=source.gainers.map(m=>({...m,securityType:"other",volume:null,turnover:null}));
  const common=source.gainers.slice(2,12).map(m=>({...m,securityType:"common-stock" as const}));
  source.commonStocks={status:"ready",gainers:common,losers:[],gainerCandidates:50,loserCandidates:50,unknownGainers:0,unknownLosers:0,reason:null};
  const fetcher=vi.fn().mockResolvedValue(new Response(null,{status:429}));
  const r=await getTopMoverPaperFeed({now,env,fetcher,getMovers:vi.fn().mockResolvedValue(source)});
  expect(r.rankFeed).toBe("SIP");expect(r.rankingAsOf).toBe(source.lastUpdated);
  expect(r.rows.map(m=>m.symbol)).toEqual(common.map(m=>m.symbol));
  expect(r.rows[0]).toMatchObject({rank:1,rankPrice:10,trade:null,features:null});
  expect(r.rows[0].reason).toMatch(/Corporate-action/);
 });
 it("does not silently substitute raw warrants if common-stock classification is unavailable",async()=>{
  const source=market();source.feed="SIP";source.commonStocks={status:"unavailable",gainers:[],losers:[],gainerCandidates:50,loserCandidates:50,unknownGainers:50,unknownLosers:50,reason:"classification unavailable"};
  const fetcher=vi.fn();
  const r=await getTopMoverPaperFeed({now,env,fetcher,getMovers:vi.fn().mockResolvedValue(source)});
  expect(r.status).toBe("unavailable");expect(r.rows).toEqual([]);expect(fetcher).not.toHaveBeenCalled();
 });
 it("rejects an old provider timestamp even with a newly checked response",async()=>{
  const source=market();source.feed="SIP";source.lastUpdated="2026-12-03T14:40:00Z";
  const r=await getTopMoverPaperFeed({now,env,fetcher:vi.fn(),getMovers:vi.fn().mockResolvedValue(source)});
  expect(r.status).toBe("unavailable");expect(r.rows).toEqual([]);
 });
 it("keeps the last verified ranking visible on weekends without requesting live IEX candles",async()=>{
  const source=market();source.session="last-completed";source.sessionDate="2026-12-04";
  source.lastUpdated="2026-12-04T20:59:00.000Z";source.checkedAt="2026-12-04T21:00:00.000Z";
  const getMovers=vi.fn().mockResolvedValue(source),fetcher=vi.fn();
  const r=await getTopMoverPaperFeed({now:new Date("2026-12-05T15:00:00Z"),env,fetcher,getMovers});
  expect(r.status).toBe("closed");expect(r.marketState).toBe("closed");
  expect(r.rows.length).toBeGreaterThan(0);expect(r.rows[0].trade).toBeNull();
  expect(getMovers).toHaveBeenCalledOnce();expect(fetcher).not.toHaveBeenCalled();
 });
 it("keeps a prior-session ranking visible before the opening bell",async()=>{
  const source=market();source.session="last-completed";source.sessionDate="2026-12-02";
  source.lastUpdated="2026-12-02T20:59:00.000Z";source.checkedAt="2026-12-02T21:00:00.000Z";
  const getMovers=vi.fn().mockResolvedValue(source),fetcher=vi.fn();
  const r=await getTopMoverPaperFeed({now:new Date("2026-12-03T14:29:50Z"),env,fetcher,getMovers});
  expect(r.status).toBe("closed");expect(r.marketState).toBe("pre-market");
  expect(r.rows.length).toBeGreaterThan(0);expect(r.refreshAfterSeconds).toBe(10);
  expect(getMovers).toHaveBeenCalledOnce();expect(fetcher).not.toHaveBeenCalled();
 });
 it("shows a fresh after-hours ranking but pauses live paper signals",async()=>{
  const source=market();source.session="after-hours";source.lastUpdated="2026-12-03T21:55:00.000Z";
  source.checkedAt="2026-12-03T22:00:00.000Z";
  source.commonStocks={status:"ready",gainers:source.gainers.slice(0,25).map(m=>({...m,securityType:"common-stock" as const})),losers:[],gainerCandidates:25,loserCandidates:0,unknownGainers:0,unknownLosers:0,reason:null};
  const getMovers=vi.fn().mockResolvedValue(source),fetcher=vi.fn();
  const r=await getTopMoverPaperFeed({now:new Date("2026-12-03T22:00:00Z"),env,fetcher,getMovers});
  expect(r.status).toBe("closed");expect(r.marketState).toBe("after-hours");
  expect(r.rows).toHaveLength(25);expect(r.rows[0].rankPrice).toBe(10);expect(r.rows[0].trade).toBeNull();
  expect(r.reason).toMatch(/After-hours/);expect(fetcher).not.toHaveBeenCalled();
 });
 it("keeps the last session ranking through the Christmas holiday and rearms for the next session",async()=>{
  const source=market();source.session="last-completed";source.sessionDate="2026-12-24";
  source.lastUpdated="2026-12-24T17:59:00.000Z";source.checkedAt="2026-12-24T18:00:00.000Z";
  const getMovers=vi.fn().mockResolvedValue(source),fetcher=vi.fn();
  const r=await getTopMoverPaperFeed({now:new Date("2026-12-25T15:00:00Z"),env,fetcher,getMovers});
  expect(r.status).toBe("closed");expect(r.rows.length).toBeGreaterThan(0);
  expect(r.refreshAfterSeconds).toBeGreaterThan(24*60*60);expect(fetcher).not.toHaveBeenCalled();
 });
 it("does not return previous rank as today's ranking",async()=>{
  const r=await getTopMoverPaperFeed({now,env,fetcher:vi.fn(),getMovers:vi.fn().mockResolvedValue({...market(),sessionDate:"2026-12-02"})});
  expect(r.status).toBe("unavailable");expect(r.rows).toEqual([]);
 });
 it("does not fabricate quotes or features when the upstream snapshot fails",async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response(null,{status:429}));
  const r=await getTopMoverPaperFeed({now,env,fetcher,getMovers:vi.fn().mockResolvedValue(market())});
  expect(r.status).toBe("unavailable");
  expect(r.rows.every(x=>x.trade===null&&x.quote===null&&x.features===null)).toBe(true);
  expect(r.refreshAfterSeconds).toBeGreaterThan(2);
 });
});
