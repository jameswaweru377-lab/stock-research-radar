import {describe,it,expect} from "vitest";
import {advanceEpisode,initialEpisodeState,type EpisodeObservation} from "./technical-episodes";
const obs=(minute:number,stage:EpisodeObservation["stage"]="confirmed",direction:EpisodeObservation["direction"]="bullish",price=100):EpisodeObservation=>({at:minute*60000,direction,stage,price,invalidation:direction==="bullish"?98:102,eligible:true});
describe("technical setup episodes",()=>{
 it("requires two consecutive confirmed bars and emits only one entry per setup",()=>{
  let state=initialEpisodeState();
  const events=[];
  for(const o of [obs(1,"early"),obs(2),obs(3),obs(4,"strong"),obs(5,"developing"),obs(6),obs(7,"strong")]){
   const r=advanceEpisode(state,o);state=r.state;events.push(...r.events);
  }
  expect(events.filter(e=>e.kind==="entry")).toHaveLength(1);
  expect(events.filter(e=>e.kind==="opened")).toHaveLength(1);
  expect(events.filter(e=>e.kind==="entry")[0].at).toBe(180000);
 });
 it("rejects duplicate and out-of-order observations",()=>{
  const a=advanceEpisode(initialEpisodeState(),obs(1));
  expect(advanceEpisode(a.state,obs(1)).events).toEqual([]);
  expect(advanceEpisode(a.state,obs(0)).state).toEqual(a.state);
 });
 it("invalidates on breach and enforces cooldown before another setup",()=>{
  let state=initialEpisodeState();
  for(const o of [obs(1),obs(2)])state=advanceEpisode(state,o).state;
  const broken=advanceEpisode(state,obs(3,"confirmed","bullish",97));
  expect(broken.events.map(e=>e.kind)).toContain("invalidated");
  expect(advanceEpisode(broken.state,obs(4)).events).toEqual([]);
  expect(advanceEpisode(broken.state,obs(8)).events.map(e=>e.kind)).toContain("opened");
 });
 it("never confirms across a missing minute or a failed gate",()=>{
  let state=advanceEpisode(initialEpisodeState(),obs(1)).state;
  let r=advanceEpisode(state,obs(3));expect(r.events.some(e=>e.kind==="entry")).toBe(false);
  r=advanceEpisode(r.state,{...obs(4),eligible:false});expect(r.events.some(e=>e.kind==="entry")).toBe(false);
  r=advanceEpisode(r.state,obs(5));expect(r.events.some(e=>e.kind==="entry")).toBe(false);
 });
});
