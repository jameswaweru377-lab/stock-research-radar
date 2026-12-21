import {describe,expect,it} from "vitest";
import {firstSessionOpeningAfter} from "@/lib/studio/market-session";
import {addBasket,evaluate,type Publication} from "./published-record";

describe("first regular-session open strictly after publication",async()=>{
 it.each([
  ["2026-12-03T07:40:00Z","2026-12-03"], // pre-open
  ["2026-12-03T14:30:00Z","2026-12-04"], // exactly at the open
  ["2026-12-03T17:00:00Z","2026-12-04"], // during the session
  ["2026-12-03T22:00:00Z","2026-12-04"], // after the close
  ["2026-12-05T12:00:00Z","2026-12-07"], // weekend
  ["2026-12-24T19:00:00Z","2026-12-28"], // early close, then holiday and weekend
  ["2029-01-02T12:00:00Z",null],        // beyond the published calendar
  ["not a time",null],
 ])("%s -> %s",(published,session)=>expect(firstSessionOpeningAfter(new Date(published))).toBe(session));
});

const publication=(asof:string,publishedAt:string):Publication=>({sha256:asof,asof,publishedAt,generatedAt:publishedAt});
const selection={selectedTop:["AAA"],industryKeys:{AAA:"A",BBB:"B"}};
const record=()=>addBasket(null,publication("2026-11-30","2026-12-03T07:40:00Z"),["AAA","BBB"],selection,{});
const bars=(o:number|null,c:number|null)=>({open:{AAA:o,SPY:500},close:{AAA:c,SPY:510}});

describe("publication-aware record",async()=>{
 it("enters at the open after publication and marks against SPY without costs",async()=>{
  const first=record()!;
  expect(first.baskets[0].entry).toBe("2026-12-03");
  const marked=await evaluate(first,"2026-12-10",()=>bars(100,120));
  expect(marked.mark).toMatchObject({status:"ok",asOf:"2026-12-10"});
  expect(marked.mark!.gross).toBeCloseTo(0.20/20,12); // one of 20 slots held; the rest is cash
  expect(marked.mark!.spy).toBeCloseTo(0.02,12);
  expect(marked.mark!.net!).toBeLessThan(marked.mark!.gross!);
 });
 it("is pending before the entry session has closed",async()=>{
  expect((await evaluate(record()!,"2026-12-02",()=>bars(100,120))).mark).toMatchObject({status:"pending",net:null,reason:"Waiting for the open of 2026-12-03"});
 });
 it("withholds the return for a missing open or mark",async()=>{
  expect((await evaluate(record()!,"2026-12-10",()=>bars(null,120))).mark).toMatchObject({status:"unavailable",net:null,spy:null});
  expect((await evaluate(record()!,"2026-12-10",()=>bars(100,null))).mark).toMatchObject({status:"unavailable",net:null});
 });
 it("ignores a same-date re-publication and needs a calendar entry day",async()=>{
  const first=record()!;
  expect(addBasket(first,publication("2026-11-30","2026-12-08T07:40:00Z"),["BBB"],selection,{})).toBe(first);
  expect(addBasket(null,publication("2026-11-30","2029-01-02T00:00:00Z"),["AAA"],selection,{})).toBeNull();
 });
 it("closes a period open to open once, and never rewrites it",async()=>{
  const two=addBasket(record(),publication("2026-12-31","2027-01-05T07:40:00Z"),["BBB"],selection,{})!;
  const asked:string[]=[];
  const done=await evaluate(two,"2027-01-06",(basket,to,toOpen)=>{asked.push(basket.entry+">"+to+(toOpen?" open":" close"));
   return toOpen?bars(100,110):{open:{BBB:50,SPY:500},close:{BBB:55,SPY:505}};});
  expect(asked[0]).toBe("2026-12-03>2027-01-05 open");
  expect(done.baskets[0].result).toMatchObject({to:"2027-01-05"});
  expect(done.baskets[0].result!.gross).toBeCloseTo(0.10/20,12);
  const again=await evaluate(done,"2027-01-07",()=>({open:{BBB:50,SPY:500},close:{BBB:60,SPY:505}}));
  expect(again.baskets[0].result).toEqual(done.baskets[0].result);
 });
});
