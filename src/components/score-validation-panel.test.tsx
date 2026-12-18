import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ScoreValidationPanel, isScoreValidationSummary } from "./score-validation-panel";
import type { ScoreValidationResult } from "../lib/studio/score-validation";

function band(band:"0-49"|"50-74"|"75-100",count:number,archived=count,pending=0,unavailable=0) {return {band,...aggregate(count),archived,pending,unavailable};}
function aggregate(count:number) { return {count,meanReturn:count?2:null,meanBenchmarkReturn:count?1:null,meanExcessReturn:count?1:null,positiveExcessCount:count}; }
const result:ScoreValidationResult={
 version:1,rubric:"five-factor-v1",status:"descriptive-only",archiveCount:1,invalidArchives:0,firstCapturedAt:"2026-11-24T07:01:00.000Z",lastCapturedAt:"2026-11-24T07:01:00.000Z",
 scoredObservations:2,unscoredObservations:1,captureCoverage:{firstSession:"2026-11-23",lastSession:"2026-11-23",weekdaysInRange:1,weekdaysWithoutCapture:0,
 distinctSymbols:3,distinctScoredSymbols:2,newsAvailableSessions:1,underReviewObservations:1,insufficientObservations:0},
 priceEvidence:"available",priceAsOf:"2026-12-04",priceRetrievedAt:"2026-12-05T07:00:00.000Z",compositeValidated:false,liveExecution:false,
 horizons:[{sessions:5,...aggregate(2),matured:2,pending:0,unavailable:0,distinctCaptureSessions:1,distinctSymbols:2,sampleStatus:"insufficient",
 bands:[band("0-49",1),band("50-74",0),band("75-100",1)]},
 {sessions:20,...aggregate(0),matured:0,pending:2,unavailable:0,distinctCaptureSessions:0,distinctSymbols:0,sampleStatus:"insufficient",
 bands:[band("0-49",0,1,1),band("50-74",0),band("75-100",0,1,1)]}],
};
describe("prospective composite audit display",()=>{
 it("shows explicit empty/unavailable state without implying a historical record",()=>{
   const empty=renderToStaticMarkup(<ScoreValidationPanel result={null} archiveStatus="empty"/>);
   expect(empty).toContain("No archived scores yet");
   expect(empty).toContain("Not validated");
   expect(empty).toContain("0 retained sessions");
   expect(empty).toContain("No historical scores are backfilled");
   expect(empty).not.toContain("+1.00");
   expect(renderToStaticMarkup(<ScoreValidationPanel result={null} archiveStatus="unavailable"/>)).toContain("Archive unavailable");
 });
 it("shows actual sample results, pending count, first capture and limits without suggesting investment action",()=>{
   const html=renderToStaticMarkup(<ScoreValidationPanel result={result} archiveStatus="stored"/>);
   expect(html).toContain("Progress toward a verdict:");expect(html).toMatch(/of 20 saved days/);
   expect(html).toContain("2026-11-24");
   expect(html).toContain("5 observed-session intervals");
   expect(html).toContain("20 observed-session intervals");
   expect(html).toContain("+1.00 pp");
   expect(html).toContain("Pending");
   expect(html).toContain("Under review");
   expect(html).toContain("90 most recent");
   expect(html).toContain("Weekdays without a capture");
   expect(html).toContain("Measured pairs");
   expect(html).toContain("2 / 100");
   expect(html).toContain("1 / 20");
   expect(html).toContain("0 / 100");
   expect(html).toContain("2026-12-04");
   expect(html).toContain("Score band coverage");
   expect(html).toContain("Unscored");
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
   expect(isScoreValidationSummary({...result,captureCoverage:{...result.captureCoverage,weekdaysWithoutCapture:2}})).toBe(false);
   expect(isScoreValidationSummary({...result,priceEvidence:"unavailable"})).toBe(false);
   expect(isScoreValidationSummary({...result,horizons:[{...result.horizons[0],sampleStatus:"descriptive-threshold-met"},result.horizons[1]]})).toBe(false);
   expect(isScoreValidationSummary({...result,horizons:[{...result.horizons[0],bands:[{...result.horizons[0].bands[0],archived:5},...result.horizons[0].bands.slice(1)]},result.horizons[1]]})).toBe(false);
 });
});
