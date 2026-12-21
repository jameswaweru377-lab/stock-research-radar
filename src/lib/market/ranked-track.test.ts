import {describe,expect,it} from "vitest";
import {chooseHoldings,chooseIndustryHoldings,rebalanceCost,rollTrack,startTrack,trackCost,trackTotals,withMonthToDate} from "./ranked-track";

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
  expect(tot.periods).toBe(1);expect(tot.portfolio).toBeCloseTo(p.net!,12);expect(tot.spy).toBeCloseTo(0.04,12);expect(tot.beatSpy).toBe((p.net??0)>0.04?1:0);
 });
});

it("keeps industry-qualified reserve holdings first, excludes unknowns, and leaves unused slots in cash",()=>{
 const syms=order(42),industries=Object.fromEntries(syms.map(s=>[s,s==="S3"?null:"Tech"]));
 const selection={selectedTop:["S0","S1","S2"],industryKeys:industries};
 expect(chooseIndustryHoldings(syms,["S39","S35","S40","S34","S33","S3"],selection)).toEqual(["S33","S34","S35"]);
 const track=startTrack("2026-11-30",syms,{S0:100,S1:100,S2:100},500,{},"now",selection);
 const mtd=withMonthToDate(track,{S0:120,S1:120,S2:120},505,"2026-12-01");
 expect(mtd.current.mtd.gross).toBeCloseTo(3*0.20/20,12);
});

it("makes capped returns unavailable when a held stock or its matched benchmark lacks a valid mark",()=>{
 const syms=["AAA","BBB"],selection={selectedTop:syms,industryKeys:{AAA:"A",BBB:"B"}};
 const first=startTrack("2026-11-30",syms,{AAA:100,BBB:100},500,{},"now",selection);
 const mtd=withMonthToDate(first,{AAA:110,BBB:null},510,"2026-12-11");
 expect(mtd.current.mtd).toMatchObject({gross:null,net:null,priced:1});
 expect(trackTotals(mtd)).toMatchObject({portfolio:null,spy:null,beatSpy:0,matchedPeriods:0});
 const next=rollTrack(first,"2026-12-31",syms,{AAA:110,BBB:NaN},510,{},"now",selection);
 expect(next.periods[0]).toMatchObject({gross:null,net:null,returns:{BBB:null}});
 expect(trackTotals(next)).toMatchObject({portfolio:null,spy:null,periods:1,matchedPeriods:0});
 const unpaired=withMonthToDate(first,{AAA:110,BBB:110},null,"2026-12-11");
 expect(unpaired.current.mtd.net).not.toBeNull();
 expect(trackTotals(unpaired)).toMatchObject({portfolio:null,spy:null});
});

it("keeps a retained top-40 name, leaves a same-date corrected version alone, caps industries and holds cash",()=>{
 const syms=order(30),industries=Object.fromEntries(syms.map((s,i)=>[s,i<10?"Oil":"I"+i]));
 const source=(generatedAt:string)=>({asof:"2026-11-30",generatedAt,code:"a",publishedAt:null});
 const first=startTrack("2026-10-30",["S25","S0","S1","S2","S3"],{},500,{},"now",{selectedTop:["S25","S0","S1","S2","S3"],industryKeys:industries});
 expect(first.current.holdings.map(h=>h.symbol)).toEqual(["S25","S0","S1","S2"]); // S3 is a fourth Oil name
 const next=rollTrack(first,"2026-11-30",syms.slice(10).concat(syms.slice(0,3)),{},510,{},"now",
  {selectedTop:[],industryKeys:industries,source:source("v1")});
 expect(next.current.holdings.map(h=>h.symbol)).toContain("S25"); // rank 16 of the new list: retained
 expect(next.current.bought).not.toContain("S25");
 expect(next.current.source).toEqual(source("v1"));
 expect(next.current.holdings.length).toBeLessThanOrEqual(20);
 expect(rollTrack(next,"2026-11-30",["S9"],{},1,{},"later",{selectedTop:["S9"],industryKeys:industries,source:source("v2")})).toBe(next);
 expect(withMonthToDate(first,Object.fromEntries(first.current.holdings.map(h=>[h.symbol,null])),500,"2026-11-02").current.mtd.gross).toBeNull();
});
