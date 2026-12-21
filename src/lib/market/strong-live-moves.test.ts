import { describe, expect, it } from "vitest";
import { strongLiveCurrent, strongLiveMoves } from "./strong-live-moves";
import type { AlpacaQuote } from "./alpaca";
const now = new Date("2026-12-21T19:00:00Z");
const previous = "2026-12-18T05:00:00Z";
const base: AlpacaQuote = {symbol:"UP",asOf:"2026-12-21T18:59:00Z",price:102, previousClose:100,previousCloseAsOf:previous,feed:"iex",changePercent:2,priceKind:"last-trade"};
const q=(symbol:string,price:number,patch:Partial<AlpacaQuote>={})=>({...base,symbol,price,...patch});
const universe=["DOWN","UP","RISE","FALL","FLAT","WRONG","OLD","STALE","MID","NOREF"];
describe("Strong current-session movers",()=>{
 it("uses all checked qualifying symbols rather than prior winners, orders both sides, and reports coverage",()=>{
  const result=strongLiveMoves(universe,universe, {
   UP:q("UP",101),RISE:q("RISE",106,{feed:"delayed_sip",asOf:"2026-12-21T18:44:00Z"}),
   DOWN:q("DOWN",99),FALL:q("FALL",93),FLAT:q("FLAT",100),UNQUALIFIED:q("UNQUALIFIED",1000),
  },now,"2026-12-18");
  expect(result.up.map(x=>x.symbol)).toEqual(["RISE","UP"]);
  expect(result.down.map(x=>x.symbol)).toEqual(["FALL","DOWN"]);
  expect(result).toMatchObject({total:10,requested:10,covered:5,session:"2026-12-21",universeSession:"2026-12-18"});
  expect(result.up[0].percentChange).toBeCloseTo(6);
  expect(result.down[0].percentChange).toBeCloseTo(-7);
 });
 it("drops wrong phases, observations from old sessions, stale/future trades and ineligible prior closes",()=>{
  const result=strongLiveMoves(universe,universe,{
   UP:q("UP",110,{asOf:"2026-12-21T19:01:00Z"}),
   WRONG:q("WRONG",110,{asOf:"2026-12-21T14:20:00Z"}),
   OLD:q("OLD",110,{asOf:"2026-12-18T18:59:00Z"}),
   STALE:q("STALE",110,{asOf:"2026-12-21T18:43:00Z"}),
   MID:q("MID",110,{priceKind:"indicative-midpoint"}),
   NOREF:q("NOREF",110,{previousCloseAsOf:"2026-12-17T05:00:00Z"}),
  },now,"2026-12-18");
  expect(result.covered).toBe(0);
  expect(result.up).toEqual([]);
 });
 it("expires cached live results and refuses to call a close or a future universe live",()=>{
  const result=strongLiveMoves(universe,["UP"],{UP:q("UP",110)},now,"2026-12-18");
  expect(strongLiveCurrent(result,new Date("2026-12-21T19:01:00Z"))).toBeTruthy();
  expect(strongLiveCurrent(result,new Date("2026-12-21T19:03:01Z"))).toBeNull();
  expect(strongLiveCurrent(result,new Date("2026-12-21T21:01:00Z"))).toBeNull();
  expect(strongLiveMoves(universe,["UP"],{UP:q("UP",110)},now,"2026-12-21").covered).toBe(0);
 });
});
