import {describe,it,expect,vi} from "vitest";
import {runDueMomentumOutcomes,type DueOutcome} from "./momentum-outcomes.server";
import type {MomentumBar} from "./momentum-engine";
const now=new Date("2026-12-03T16:00:00Z"),id="12345678-1234-4234-8234-123456789012";
const event:DueOutcome={id,symbol:"AAA",sessionDate:"2026-12-03",createdAt:"2026-12-03T15:15:14Z"};
const bars=(start:number):MomentumBar[]=>Array.from({length:15},(_,i)=>({timestamp:new Date(start+i*60000).toISOString(),open:100,high:102,low:99,close:i===4?101:100,volume:1000}));
describe("delayed consolidated outcome tracker",()=>{
 it("starts after the recorded event and never fetches until 15-minute outcome is also at least 15 minutes old",async()=>{
  const due=vi.fn().mockResolvedValue([event,{...event,id:"12345678-1234-4234-8234-123456789013",createdAt:"2026-12-03T15:38:14Z"}]);
  const load=vi.fn(async(_symbols:string[],start:number)=>({AAA:bars(start)})),save=vi.fn().mockResolvedValue(1);
  expect(await runDueMomentumOutcomes({now,due,load,save})).toMatchObject({checked:1,stored:1});
  expect(load).toHaveBeenCalledWith(["AAA"],Date.parse("2026-12-03T15:16:00Z"),Date.parse("2026-12-03T15:31:00Z"));
  expect(save.mock.calls[0][0]).toEqual([{id,mark5:0.010000000000000009,mark15:0,high15:0.020000000000000018,low15:-0.010000000000000009}]);
 });
 it("does not store a made-up result when provider requests fail",async()=>{
  const save=vi.fn();
  const result=await runDueMomentumOutcomes({now,due:vi.fn().mockResolvedValue([event]),load:vi.fn().mockRejectedValue(Error("unavailable")),save});
  expect(save).not.toHaveBeenCalled();expect(result).toMatchObject({checked:0,stored:0});
 });
 it("keeps outcome horizons inside the original regular session",async()=>{
  const closeEvent={...event,createdAt:"2026-12-02T20:55:22Z",sessionDate:"2026-12-02"};
  const load=vi.fn(async(_s:string[],start:number)=>({AAA:bars(start)})),save=vi.fn().mockResolvedValue(1);
  await runDueMomentumOutcomes({now,due:vi.fn().mockResolvedValue([closeEvent]),load,save});
  expect(load).toHaveBeenCalledWith(["AAA"],Date.parse("2026-12-02T20:56:00Z"),Date.parse("2026-12-02T21:00:00Z"));
  expect(save.mock.calls[0][0][0]).toMatchObject({id,mark5:null,mark15:null,high15:null,low15:null});
 });
});
