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

it("measures 5 and 15 minutes starting at the decision slot rather than a stale signal bar",async()=>{
 const {measureForwardPath}=await import("./momentum-historical-replay");
 const t=Date.parse("2026-12-02T15:00:00Z");
 const bars:MomentumBar[]=Array.from({length:18},(_,i)=>({timestamp:new Date(t+(i-3)*60000).toISOString(),open:i>=3?100:90,high:i>=3?110:500,low:i>=3?95:1,close:i===7?103:i===17?101:100,volume:1000}));
 expect(measureForwardPath(bars,t)).toMatchObject({mark5:0.030000000000000027,mark15:0.010000000000000009,high15:0.10000000000000009,low15:-0.050000000000000044});
 expect(measureForwardPath(bars.filter((_,i)=>i!==9),t)).toMatchObject({mark5:0.030000000000000027,mark15:null,high15:null,low15:null});
 expect(measureForwardPath(bars.filter((_,i)=>i!==3),t)).toMatchObject({mark5:null,mark15:null});
});

it("ranks only positive same-session movers against a completed prior close, excluding stale or future bars",async()=>{
 const {rankCohortMovers}=await import("./momentum-historical-replay");
 const now=new Date("2026-12-02T15:00:00Z");
 const bar=(close:number,offset:number)=>({timestamp:new Date(now.valueOf()+offset*60000).toISOString(),open:close,high:close,low:close,close,volume:100});
 expect(rankCohortMovers({AAA:bar(11,-1),BBB:bar(12,-1),CCC:bar(9,-1),DDD:bar(30,0),EEE:bar(20,-4)}, {AAA:10,BBB:10,CCC:10,DDD:10,EEE:10},now)).toEqual(["BBB","AAA"]);
});
