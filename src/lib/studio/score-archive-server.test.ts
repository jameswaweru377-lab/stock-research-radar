import {describe,it,expect,vi} from "vitest";
import {readScoreArchives,writeScoreDay,scoreValidationResponse} from "./score-archive-server";
import type {DailyReport} from "./daily-report";
import type {ScoreArchive} from "./score-validation";
const config={url:"https://abcdefghijklmnopqrst.supabase.co",publishableKey:"sb_publishable_"+"x".repeat(32),token:"a".repeat(64)};
const archive:ScoreArchive={version:1,rubric:"five-factor-v1",session:"2026-11-23",generatedAt:"2026-11-24T07:00:00.000Z",capturedAt:"2026-11-24T07:01:00.000Z",source:"Alpaca IEX daily",adjustmentMethod:"split",benchmarkClose:100,benchmarkRetrievedAt:"2026-11-24T07:00:00.000Z",newsStatus:"ok",newsRetrievedAt:"2026-11-24T06:59:00.000Z",companies:[{symbol:"ANF",status:"researched",score:75,close:50,priceRetrievedAt:"2026-11-24T07:00:00.000Z",fundamentalAsOf:"2026-09-30",fundamentalRetrievedAt:"2026-11-24T07:00:00.000Z"}]};
const report:DailyReport={version:1,session:archive.session,generatedAt:archive.generatedAt,status:"ready",market:{benchmark:"SPY",status:"ok",asOf:archive.session,retrievedAt:archive.benchmarkRetrievedAt,regime:"Bullish trend",return1d:1},coverage:{requested:1,researched:1,underReview:0,insufficient:0},news:{status:"ok",retrievedAt:archive.newsRetrievedAt,materialCount:0}};
describe("score observation infrastructure",()=>{
 it("never requests research data when the archive is empty or unavailable",async()=>{const getSnapshot=vi.fn();for(const status of ["empty","unavailable"] as const){const res=await scoreValidationResponse(async()=>({status,records:[]}),getSnapshot);expect(res).toEqual({archiveStatus:status,result:null});}expect(getSnapshot).not.toHaveBeenCalled()});
 it("retains actual capture metadata if price evidence cannot be fetched",async()=>{
  const getSnapshot=vi.fn(async()=>{throw Error("Provider unavailable")});
  const res=await scoreValidationResponse(async()=>({status:"stored",records:[archive]}),getSnapshot,()=>new Date("2026-11-28T00:00:00Z"));
  expect(res.archiveStatus).toBe("stored");
  expect(res.result).toMatchObject({archiveCount:1,scoredObservations:1,priceEvidence:"unavailable"});
  expect(res.result?.horizons[0]).toMatchObject({matured:0,pending:0,unavailable:1});
  expect(getSnapshot).toHaveBeenCalledOnce();
 });
 it("avoids price requests for an archive containing only unscored observations",async()=>{
  const getSnapshot=vi.fn();
  const unscored:ScoreArchive={...archive,companies:[{...archive.companies[0],status:"under-review",score:null}]};
  const res=await scoreValidationResponse(async()=>({status:"stored",records:[unscored]}),getSnapshot,()=>new Date("2026-11-28T00:00:00Z"));
  expect(res.result).toMatchObject({archiveCount:1,unscoredObservations:1,scoredObservations:0,priceEvidence:"not-needed"});
  expect(getSnapshot).not.toHaveBeenCalled();
 });
 it("rejects future capture claims before making a provider request",async()=>{
  const getSnapshot=vi.fn();
  const res=await scoreValidationResponse(async()=>({status:"stored",records:[archive]}),getSnapshot,()=>new Date("2026-11-23T00:00:00Z"));
  expect(res).toEqual({archiveStatus:"unavailable",result:null});
  expect(getSnapshot).not.toHaveBeenCalled();
 });
 it("reads a bounded fixed-schema public-evidence archive through the restricted RPC",async()=>{const fetcher=vi.fn(async()=>Response.json([archive]));expect(await readScoreArchives(config,fetcher)).toMatchObject({status:"stored",records:[archive]});expect(fetcher).toHaveBeenCalledWith(config.url+"/rest/v1/rpc/radar_studio_score_read",expect.objectContaining({method:"POST",redirect: "manual",body:JSON.stringify({p_token:config.token})}));});
 it("rejects malformed and duplicate records, and disabled configuration",async()=>{for(const value of [[{...archive,watchlist:["ANF"]}],[archive,archive]])expect((await readScoreArchives(config,async()=>Response.json(value))).status).toBe("unavailable");expect((await readScoreArchives(null,vi.fn())).status).toBe("unavailable")});
 it("atomically writes the report and observation, refusing mismatched dates",async()=>{const fetcher=vi.fn(async()=>Response.json("inserted"));expect(await writeScoreDay(report,archive,config,fetcher)).toBe("inserted");expect(fetcher).toHaveBeenCalledWith(config.url+"/rest/v1/rpc/radar_studio_score_record",expect.objectContaining({body:JSON.stringify({p_report:report,p_observation:archive,p_token:config.token})}));expect(await writeScoreDay({...report,session:"2026-11-20"},archive,config,fetcher)).toBe("unavailable");expect(fetcher).toHaveBeenCalledOnce()});
});
