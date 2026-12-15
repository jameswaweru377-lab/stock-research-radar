import {describe,expect,it} from "vitest";
import {chooseHoldings,rebalanceCost,rollTrack,startTrack,trackCost,trackTotals,withMonthToDate} from "./ranked-track";

const order=(n:number,prefix="S")=>Array.from({length:n},(_,i)=>prefix+i);

describe("Ranked live track record",()=>{
 it("follows the tested buffer rule: keep while in the top 40, refill from the top",()=>{
  const first=chooseHoldings(order(60),[]);
  expect(first).toEqual(order(20));
  // S0 falls to rank 35 (kept), S1 to rank 45 (sold); the best new name fills the gap.
  const next=order(60).filter(s=>s!=="S0"&&s!=="S1");next.splice(34,0,"S0");next.splice(44,0,"S1");
  const held=chooseHoldings(next,first);
  expect(held).toContain("S0");expect(held).not.toContain("S1");expect(held).toHaveLength(20);
  expect(held).toContain("S20");expect(held).not.toContain("S21");
 });
 it("charges costs only on what changes",()=>{
  const {sold,bought,cost}=rebalanceCost(["A","B"],["B","C"],{A:200e6,C:1e6});
  expect(sold).toEqual(["A"]);expect(bought).toEqual(["C"]);
  expect(cost).toBeCloseTo((trackCost(200e6)+trackCost(1e6))/20,12);
 });
 it("starts, shows the month to date, closes the month at the next ranking, and totals",()=>{
  const syms=order(20),bases=Object.fromEntries(syms.map(s=>[s,100])),dv=Object.fromEntries(syms.map(s=>[s,50e6]));
  let t=startTrack("2026-11-30",order(40),bases,500,dv,"2026-12-15T00:00:00Z");
  expect(t.current.holdings).toHaveLength(20);
  expect(t.current.cost).toBeCloseTo(trackCost(50e6),12); // 20 buys × 1/20
  t=withMonthToDate(t,Object.fromEntries(syms.map(s=>[s,110])),510,"2026-12-14");
  expect(t.current.mtd.gross).toBeCloseTo(0.10,12);
  expect(t.current.mtd.spy).toBeCloseTo(0.02,12);
  expect(t.current.mtd.priced).toBe(20);
  // New ranking on 31 Dec: S0 gone from the top 40; one holding has no end price (counts 0).
  const closes:Record<string,number|null>=Object.fromEntries(syms.map(s=>[s,105]));closes.S19=null;closes.S40=50;
  const nextOrder=[...order(40).slice(1),"S40"];
  t=rollTrack(t,"2026-12-31",nextOrder,closes,520,{...dv,S40:1e6},"2027-01-03T00:00:00Z");
  expect(t.periods).toHaveLength(1);
  const p=t.periods[0];
  expect(p.gross).toBeCloseTo(19*0.05/20,12);
  expect(p.net).toBeCloseTo((1+19*0.05/20)*(1-trackCost(50e6))-1,12);
  expect(p.spy).toBeCloseTo(0.04,12);
  // S19 had no end price but is still in the top 40, so it is kept; S0 left the top 40 and is replaced by S20.
  expect(t.current.holdings.map(h=>h.symbol)).not.toContain("S0");
  expect(t.current.holdings.map(h=>h.symbol)).toContain("S20");
  expect(t.current.sold).toEqual(["S0"]);expect(t.current.bought).toEqual(["S20"]);
  expect(t.current.mtd.net).toBeNull();
  // Rolling again with the same date changes nothing.
  expect(rollTrack(t,"2026-12-31",nextOrder,closes,520,dv,"x")).toBe(t);
  const tot=trackTotals(t);
  expect(tot.periods).toBe(1);expect(tot.portfolio).toBeCloseTo(p.net,12);expect(tot.spy).toBeCloseTo(0.04,12);expect(tot.beatSpy).toBe(p.net>0.04?1:0);
 });
});
