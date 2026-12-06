import {describe,it,expect} from "vitest";
import {formingMinute} from "./forming-minute";
describe("forming minute",()=>{
 const now=Date.parse("2026-12-06T12:00:10Z"),stamp=(t:number)=>new Date(t).toISOString();
 it("uses trade then a newer midpoint, retaining provisional extremes",()=>{
  const first=formingMinute(null,undefined,null,{price:100,asOf:stamp(now-1000)},now)!;
  const next=formingMinute(first,undefined,{bid:102,ask:104,asOf:stamp(now)},null,now)!;
  expect(next.kind).toBe("midpoint");expect(next.bar.close).toBeCloseTo(101.95);expect(next.bar.low).toBe(100);expect(next.bar.volume).toBe(0);
 });
 it("rejects crossed, stale and prior-minute observations",()=>{
  expect(formingMinute(null,undefined,{bid:104,ask:102,asOf:stamp(now)},null,now)).toBeNull();
  expect(formingMinute(null,undefined,{bid:102,ask:104,asOf:stamp(now-20000)},null,now)).toBeNull();
 });
});
