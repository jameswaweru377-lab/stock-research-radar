import {describe,expect,it} from "vitest";
import {momentumAlerts,MOMENTUM_PER_RUN} from "./momentum";
import {parseSettings,defaults} from "./engine";
import type {StoredMomentumEvent} from "../market/momentum-store.server";

const now=new Date("2026-12-10T16:00:00Z");
const event=(symbol:string,over:Partial<StoredMomentumEvent>={}):StoredMomentumEvent=>({id:"e-"+symbol,symbol,previousStage:"unusual-activity",stage:"early-momentum",score:70,asOf:"2026-12-10T15:50:00Z",alertEligible:true,createdAt:"2026-12-10T15:52:00Z",...over});

describe("Momentum Radar phone alerts",()=>{
 it("sends eligible fresh stage changes as research signals with the radar's source",()=>{
  const [row]=momentumAlerts(now,[event("ACME")],[]);
  expect(row).toMatchObject({kind:"runner",symbol:"ACME",url:"/stocks/ACME",dedupe_key:"momentum:e-ACME",data:{source:"Momentum Radar",asOf:"2026-12-10T15:50:00Z",stage:"early-momentum"}});
  expect(row.body).toContain("not a buy instruction");
 });
 it("skips ineligible, stale, overextended and already-sent events",()=>{
  const events=[event("A",{alertEligible:false}),event("B",{createdAt:"2026-12-10T15:00:00Z"}),event("C",{stage:"overextended"}),event("D",{stage:"unusual-activity"}),event("E")];
  expect(momentumAlerts(now,events,[{symbol:"E",kind:"runner",created_at:now.toISOString(),data:{},dedupe_key:"momentum:e-E"}])).toEqual([]);
 });
 it("keeps the highest scores and caps each run",()=>{
  const rows=momentumAlerts(now,Array.from({length:9},(_,i)=>event("S"+i,{score:i*10})),[]);
  expect(rows).toHaveLength(MOMENTUM_PER_RUN);expect(rows[0].symbol).toBe("S8");
 });
 it("turns momentum alerts on for saved settings that predate the option",()=>{
  const {momentum:_unused,...older}=defaults;void _unused;
  expect(parseSettings(older)?.momentum).toBe(true);
  expect(parseSettings({...defaults,momentum:false})?.momentum).toBe(false);
 });
});
