import {expect,it} from "vitest";
import {completeLookback} from "./momentum";
import {researchSessions} from "../../src/lib/market/research-calendar";
it("rejects a stale end, missing session, duplicate and holiday",()=>{
 const dates=researchSessions("2025-01-01","2026-12-18").slice(-253);
 const bars=dates.map(t=>({t,o:100,h:101,l:99,c:100,v:1}));
 expect(completeLookback(bars,dates)).toBe(true);
 for(const wrong of [bars.slice(1),bars.slice(0,-1),bars.with(50,bars[49]),bars.with(50,{...bars[50],t:"2026-04-03"})]){
  expect(completeLookback(wrong,dates)).toBe(false);
 }
});
