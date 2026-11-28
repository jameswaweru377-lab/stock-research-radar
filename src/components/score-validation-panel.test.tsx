import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ScoreValidationPanel, isScoreValidationSummary } from "./score-validation-panel";
import type { ScoreValidationResult } from "../lib/studio/score-validation";

function aggregate(count:number) { return {count,meanReturn:count?2:null,meanBenchmarkReturn:count?1:null,meanExcessReturn:count?1:null,positiveExcessCount:count}; }
const result:ScoreValidationResult={
 version:1,rubric:"five-factor-v1",status:"descriptive-only",archiveCount:1,invalidArchives:0,firstCapturedAt:"2026-11-24T07:01:00.000Z",lastCapturedAt:"2026-11-24T07:01:00.000Z",
 scoredObservations:2,unscoredObservations:1,priceEvidence:"available",compositeValidated:false,liveExecution:false,
 horizons:[{sessions:5,...aggregate(2),matured:2,pending:0,unavailable:0,distinctCaptureSessions:1,distinctSymbols:2,sampleStatus:"insufficient",
 bands:[{band:"0-49",...aggregate(1)},{band:"50-74",...aggregate(0)},{band:"75-100",...aggregate(1)}]},
 {sessions:20,...aggregate(0),matured:0,pending:2,unavailable:0,distinctCaptureSessions:0,distinctSymbols:0,sampleStatus:"insufficient",
 bands:[{band:"0-49",...aggregate(0)},{band:"50-74",...aggregate(0)},{band:"75-100",...aggregate(0)}]}],
};
describe("prospective composite audit display",()=>{
 it("shows explicit empty/unavailable state without implying a historical record",()=>{
   const empty=renderToStaticMarkup(<ScoreValidationPanel result={null} archiveStatus="empty"/>);
   expect(empty).toContain("No archived scores yet");
   expect(empty).toContain("Not validated");
   expect(empty).not.toContain("+1.00");
   expect(renderToStaticMarkup(<ScoreValidationPanel result={null} archiveStatus="unavailable"/>)).toContain("Archive unavailable");
 });
 it("shows actual sample results, pending count, first capture and limits without suggesting investment action",()=>{
   const html=renderToStaticMarkup(<ScoreValidationPanel result={result} archiveStatus="stored"/>);
   expect(html).toContain("2026-11-24");
   expect(html).toContain("5 observed-session intervals");
   expect(html).toContain("20 observed-session intervals");
   expect(html).toContain("+1.00 pp");
   expect(html).toContain("Pending");
   expect(html).toContain("Not validated");
   expect(html).toContain("overlap");
   expect(html).toContain("first completed close after the capture date");
 });
 it("accepts only non-executable, coherent summary payloads",()=>{
   expect(isScoreValidationSummary(result)).toBe(true);
   expect(isScoreValidationSummary({...result,compositeValidated:true})).toBe(false);
   expect(isScoreValidationSummary({...result,archiveCount:0})).toBe(false);
   expect(isScoreValidationSummary({...result,horizons:[result.horizons[0],result.horizons[0]]})).toBe(false);
   expect(isScoreValidationSummary({...result,horizons:[{...result.horizons[0],matured:3},result.horizons[1]]})).toBe(false);
 });
});
