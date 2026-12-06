import {describe,it,expect} from "vitest";
import {readings,resolveRows,summarize} from "./research-btc-forward.mjs";
describe("BTC forward research",()=>{
 it("excludes forming bars and resolves only exact future timestamps",()=>{
  const start=Date.UTC(2026,11,6),rows=Array.from({length:100},(_,i)=>({t:new Date(start+i*60000).toISOString(),o:100+i,h:101+i,l:99+i,c:100+i,v:1}));
  const row=readings(rows,start+80*60000);
  expect(row.t).toBe(rows[79].t);expect(row.close).toBe(179);
  expect(row.ema20).toBe("above");expect(row.risk.C).toBeNull();
  resolveRows([row],rows.slice(0,95));
  expect(row.returns[15]).toBeCloseTo(100*(194/179-1));
  expect(row.returns[30]).toBeUndefined();
  expect(summarize([row]).horizons[30].missing).toBe(1);
 });
});
