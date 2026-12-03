import {describe,it,expect} from "vitest";
import {replayMomentumCohort} from "./momentum-historical-replay";
import type {MomentumBar} from "./momentum-engine";
describe("fixed cohort historical replay",()=>{
 it("never uses future sessions for the baseline",()=>{
  const day="2026-12-02";
  const bars:MomentumBar[]=Array.from({length:390},(_,i)=>({timestamp:new Date(Date.parse(day+"T14:30:00Z")+i*60000).toISOString(),open:10,high:11,low:9,close:10,volume:1000}));
  const dates=["2026-12-03","2026-12-04","2026-12-07","2026-12-08","2026-12-09"];
  const sessions=Object.fromEntries([day,...dates].map(d=>[d,{AAA:bars.map(b=>({...b,timestamp:b.timestamp.replace(day,d)}))}]));
  const result=replayMomentumCohort(sessions,{AAA:dates.map(sessionDate=>({sessionDate,close:10,volume:100000,vwap:10}))},[day],["AAA"]);
  expect(result.slots).toBe(25);expect(result.candidateCount).toBe(25);expect(result.assessed).toBe(0);expect(result.rows).toEqual([]);
 });
});
