import {describe,it,expect,vi} from "vitest";
import {momentumScanSlot,selectScanCandidates,runMarketMomentumScan,buildScannerObservations} from "./momentum-ingestion.server";
import type {MomentumBar} from "./momentum-engine";
import type {MomentumUniverseResult,LatestBarsResult} from "./alpaca-momentum-data.server";
const now=new Date("2026-12-03T15:00:05Z");
const instant=(i:number)=>new Date(Date.parse("2026-12-03T14:30:00Z")+i*60000).toISOString();
const bar=(i:number,close=10.1):MomentumBar=>({timestamp:instant(i),open:10,high:Math.max(close,10.1),low:9.9,close,volume:1000});
const universe:MomentumUniverseResult={status:"ok",symbols:["AAA","BBB","CCC"],activeUsEquityAssets:3,tradableListedAssets:3,candidateCount:3,excludedCount:0,reason:null};
const latest:LatestBarsResult={status:"ok",feed:"IEX",requestedCount:3,freshBars:{AAA:bar(29,10.6),BBB:bar(29,9.6),CCC:bar(30,20)},staleCount:0,missingCount:0,invalidCount:0,batches:1,reason:null};
const assessment={status:"completed" as const,candidates:0,assessed:0,skipped:0,detected:0,stored:0,newEvents:[],storageFailedBatches:0};
describe("scheduled IEX scan",()=>{
 it("accepts regular-session quarter-hour slots after sufficient closed bars; no weekends or open bell",()=>{
  expect(momentumScanSlot(now)).toBe("2026-12-03T15:00:00.000Z");
  expect(momentumScanSlot(new Date("2026-12-03T14:30:00Z"))).toBeNull();
  expect(momentumScanSlot(new Date("2026-12-03T15:08:00Z"))).toBe("2026-12-03T15:00:00.000Z");
  expect(momentumScanSlot(new Date("2026-12-03T15:14:59Z"))).toBe("2026-12-03T15:00:00.000Z");
  expect(momentumScanSlot(new Date("2026-12-05T15:00:00Z"))).toBeNull();
 });
 it("selects directional movers on completed bars only, bounded and with prior candidates",()=>{
  expect(selectScanCandidates(latest.freshBars,now,["BBB"],6)).toEqual(["AAA","BBB"]);
  expect(selectScanCandidates(latest.freshBars,now,[],1)).toEqual(["AAA"]);
 });
 it("claims before any provider work and persists coverage even when no signals",async()=>{
  const claim=vi.fn().mockResolvedValue("claimed"),complete=vi.fn().mockResolvedValue(true),loadUniverse=vi.fn().mockResolvedValue(universe),loadLatest=vi.fn().mockResolvedValue(latest);
  const observations=vi.fn().mockResolvedValue([]),assess=vi.fn().mockResolvedValue(assessment);
  const r=await runMarketMomentumScan({clock:()=>now,claim,complete,loadUniverse,loadLatest,observations,assess,previous:vi.fn().mockResolvedValue([])});
  expect(claim).toHaveBeenCalledWith("2026-12-03T15:00:00.000Z");
  expect(claim.mock.invocationCallOrder[0]).toBeLessThan(loadUniverse.mock.invocationCallOrder[0]);
  expect(observations.mock.calls[0][0]).toEqual(["AAA","BBB"]);
  expect(r).toMatchObject({status:"partial",universe:3,requested:3,fresh:2,candidates:2,assessed:0,stored:0});
  expect(complete).toHaveBeenCalledOnce();
 });
 it("duplicate claim and closed market generate no provider requests",async()=>{
  const loadUniverse=vi.fn();
  const d={clock:()=>now,claim:vi.fn().mockResolvedValue("already-run"),loadUniverse};
  expect((await runMarketMomentumScan(d)).status).toBe("already-run");
  expect((await runMarketMomentumScan({...d,clock:()=>new Date("2026-12-03T22:00:00Z")})).status).toBe("closed");
  expect(loadUniverse).not.toHaveBeenCalled();
 });
 it("does not call the assessment or persist invented observations when latest bars fail",async()=>{
  const assess=vi.fn(),complete=vi.fn().mockResolvedValue(true);
  const r=await runMarketMomentumScan({clock:()=>now,claim:vi.fn().mockResolvedValue("claimed"),complete,loadUniverse:vi.fn().mockResolvedValue(universe),loadLatest:vi.fn().mockResolvedValue({...latest,status:"unavailable",freshBars:{}}),assess});
  expect(r.status).toBe("unavailable");expect(assess).not.toHaveBeenCalled();expect(complete).toHaveBeenCalledOnce();
 });
 it("builds an as-of baseline from distinct prior sessions only and excludes split symbols",()=>{
  const current={AAA:Array.from({length:30},(_,i)=>bar(i)),BBB:Array.from({length:30},(_,i)=>bar(i))};
  const days=["2026-11-25","2026-11-27","2026-11-30","2026-12-01","2026-12-02"];
  const history=days.map(date=>({sessionDate:date,sessionStartTimestamp:date+"T14:30:00.000Z",bars:Array.from({length:30},(_,i)=>({...bar(i),timestamp:new Date(Date.parse(date+"T14:30:00Z")+i*60000).toISOString()}))}));
  const daily=days.map(sessionDate=>({sessionDate,close:10,volume:100000,vwap:null}));
  const result=buildScannerObservations(["AAA","BBB"],current,{AAA:history,BBB:history},{AAA:daily,BBB:daily},["BBB"],now);
  expect(result.map(x=>x.symbol)).toEqual(["AAA"]);expect(result[0].baseline.volumeSampleSessions).toBe(5);
 });
});

it("uses bounded, unadjusted IEX histories, rejects unfinished bars and skips instruments with a split",async()=>{
 const {fetchMomentumObservations}=await import("./momentum-ingestion.server");
 let currentPages=0;
 const fetcher=vi.fn(async(input:URL|string|Request)=>{
  const u=new URL(String(input)),syms=u.searchParams.get("symbols");
  if(u.pathname.includes("corporate-actions"))return Response.json({corporate_actions:{forward_splits:[{symbol:"BBB",ex_date:"2026-12-02"}]},next_page_token:null});
  expect(syms).toBe("AAA");expect(u.searchParams.get("feed")).toBe("iex");expect(u.searchParams.get("adjustment")).toBe("raw");
  if(u.searchParams.get("timeframe")==="1Day"){
   return Response.json({bars:{AAA:["2026-11-23","2026-11-24","2026-11-25","2026-11-27","2026-11-30","2026-12-01","2026-12-02"].map(d=>({t:d+"T05:00:00Z",o:10,h:11,l:9,c:10,v:100000,vw:10}))},next_page_token:null});
  }
  const start=Date.parse(u.searchParams.get("start")!);const end=Date.parse(u.searchParams.get("end")!);
  const count=Math.min(31,(end-start)/60000+1);
  const bars=Array.from({length:count},(_,i)=>({t:new Date(start+i*60000).toISOString(),o:10,h:11,l:9,c:10.1,v:1000}));
  if(start===Date.parse("2026-12-03T14:30:00Z")){
   currentPages++;
   if(u.searchParams.get("page_token")==="current-page-2")return Response.json({bars:{AAA:bars.slice(15)},next_page_token:null});
   return Response.json({bars:{AAA:bars.slice(0,15)},next_page_token:"current-page-2"});
  }
  return Response.json({bars:{AAA:bars},next_page_token:null});
 });
 const rows=await fetchMomentumObservations(["AAA","BBB"],now,{env:{ALPACA_API_KEY:"fixture",ALPACA_API_SECRET:"fixture"},fetcher:fetcher as typeof fetch});
 expect(rows.map(x=>x.symbol)).toEqual(["AAA"]);expect(rows[0].sessionBars).toHaveLength(30);expect(fetcher).toHaveBeenCalledTimes(12);
 expect(currentPages).toBe(2);
 expect(await fetchMomentumObservations([],now,{env:{ALPACA_API_KEY:"fixture",ALPACA_API_SECRET:"fixture"},fetcher:fetcher as typeof fetch})).toEqual([]);
 expect(fetcher).toHaveBeenCalledTimes(12);
});

it("pre-screens lower-ranked fresh stocks when the top candidates lack six contiguous bars or are below the existing price gate",async()=>{
 const {selectHistoryCandidates}=await import("./momentum-ingestion.server");
 const complete=Array.from({length:6},(_,i)=>bar(24+i,10.5));
 const sparse=complete.filter((_,i)=>i!==3);
 const penny=complete.map(b=>({...b,open:.9,high:.95,low:.8,close:.9}));
 const current={AAA:sparse,BBB:penny,CCC:complete,DDD:complete};
 expect(selectHistoryCandidates(["AAA","BBB","CCC","DDD"],current,now)).toEqual(["CCC","DDD"]);
});
it("expands discovery to 50 symbols and the full-assessment target to 12",async()=>{
 const symbols=Array.from({length:22},(_,i)=>"S"+String(i).padStart(2,"0"));
 const observed=Object.fromEntries(symbols.map((s,i)=>[s,bar(29,15-i/10)]));
 const observations=vi.fn().mockResolvedValue([]);
 const result=await runMarketMomentumScan({
  clock:()=>now,claim:vi.fn().mockResolvedValue("claimed"),complete:vi.fn().mockResolvedValue(true),
  loadUniverse:vi.fn().mockResolvedValue({...universe,symbols,candidateCount:22}),
  loadLatest:vi.fn().mockResolvedValue({...latest,freshBars:observed,requestedCount:22}),
  observations,assess:vi.fn().mockResolvedValue(assessment),previous:vi.fn().mockResolvedValue([]),
 });
 expect(observations.mock.calls[0][0]).toHaveLength(22);
 expect(result).toMatchObject({candidates:12,assessed:0,status:"partial"});
});

it("reserves discovery priority for very active stocks before they become top price movers",()=>{
 const candidates:Record<string,MomentumBar>=Object.fromEntries(Array.from({length:18},(_,i)=>["P"+i,{...bar(29,10.5-i*.01),volume:1000}]));
 candidates.ACTIVE={...bar(29,10.01),volume:500000};
 const result=selectScanCandidates(candidates,now,[],18);
 expect(result).toHaveLength(18);
 expect(result.slice(0,12)).toContain("ACTIVE");
 expect(result.slice(0,12)).toContain("P0");
});

it("computes multi-session and premarket context from verified IEX evidence",()=>{
 const current={AAA:Array.from({length:30},(_,i)=>bar(i,11))};
 const days=["2026-11-25","2026-11-27","2026-11-30","2026-12-01","2026-12-02"];
 const history=days.map(date=>({sessionDate:date,sessionStartTimestamp:date+"T14:30:00.000Z",bars:Array.from({length:30},(_,i)=>({...bar(i),timestamp:new Date(Date.parse(date+"T14:30:00Z")+i*60000).toISOString()}))}));
 const daily=days.map(sessionDate=>({sessionDate,close:10,volume:100000,vwap:null}));
 const premarket=[{...bar(-10,10.2),open:10},{...bar(-1,10.5),open:10.2}];
 const [row]=buildScannerObservations(["AAA"],current,{AAA:history},{AAA:daily},[],now,{AAA:premarket});
 expect(row.sessionContext).toMatchObject({return2d:expect.closeTo(.1),return5d:expect.closeTo(.1),premarket:{observedBars:2,volume:2000,returnFromFirstTrade:expect.closeTo(.05)}});
 const [without]=buildScannerObservations(["AAA"],current,{AAA:history},{AAA:daily},[],now);
 expect(without.sessionContext?.premarket).toBeNull();
});


it("prioritizes consolidated SIP gainers alongside fresh one-minute movers",()=>{
 const symbols=Array.from({length:20},(_,i)=>"S"+String(i).padStart(2,"0"));
 const bars:Record<string,MomentumBar>=Object.fromEntries(symbols.map((s,i)=>[s,{...bar(29,10.01+i*.001),volume:1000+i}]));
 const selected=selectScanCandidates(bars,now,[],18,"mixed",["S18","S19"]);
 expect(selected.slice(0,2)).toEqual(["S18","S19"]);
 expect(selected).toHaveLength(18);
});
