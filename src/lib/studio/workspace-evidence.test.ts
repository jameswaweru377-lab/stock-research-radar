import { expect, it, describe } from "vitest";
import { chartCoordinates, researchPriority, readStudioSnapshot } from "./workspace-evidence";
import type { CompanyResearch, StudioSnapshot } from "./types";
const date = "2026-11-29T07:00:00Z";
const now = Date.parse(date);
const company = { score: 83, status: "researched", performance: { status: "ok" }, fundamentals: { status: "ok" } } as CompanyResearch;
const snapshot = { generatedAt: date, news: { status: "ok", retrievedAt: date } } as StudioSnapshot;
describe("workspace evidence", () => {
  it("withholds scores for stale, disputed or missing news and unresearched names", () => {
    expect(researchPriority(company, snapshot, now)).toBe(83);
    expect(researchPriority(company, snapshot, now + 16 * 60_000)).toBeNull();
    expect(researchPriority({...company, status: "under-review"}, snapshot, now)).toBeNull();
    expect(researchPriority(company, {...snapshot, news: {...snapshot.news, status: "unavailable"}}, now)).toBeNull();
    expect(researchPriority(undefined, snapshot, now)).toBeNull();
  });
  it("rejects malformed or execution-enabled snapshots", () => {
    expect(readStudioSnapshot({ liveExecution: true })).toBeNull();
    expect(readStudioSnapshot({ liveExecution: false, generatedAt: date })).toBeNull();
  });
  it("does not invent a chart with fewer than two genuine points", () => {
    expect(chartCoordinates([], 100, 50)).toBeNull();
    expect(chartCoordinates([{date,value:5}], 100, 50)).toBeNull();
  });
  it("keeps a flat chart centered, and scales only genuine finite values", () => {
    const points = chartCoordinates([{date,value:5}, {date:"2026-11-29T08:00:00Z",value:5}, {date:"invalid",value:90}],100,50);
    expect(points?.points).toEqual([{x:2,y:25},{x:98,y:25}]);
    expect(points?.max).toBe(5);
  });
});

it("spaces real intraday observations by elapsed time, not by row index",()=>{
 const points=[{date:"2026-11-30T16:00:00Z",value:100},{date:"2026-11-30T16:01:00Z",value:101},{date:"2026-11-30T16:10:00Z",value:99}];
 const result=chartCoordinates(points,100,50,0,true);
 expect(result?.points.map(p=>p.x)).toEqual([0,10,100]);
});
