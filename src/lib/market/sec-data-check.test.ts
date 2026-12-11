import {describe,expect,it,vi} from "vitest";
import {checkRequest,heldBack,impossibleReasons,parseCheck,runDataCheck,suspectReasons,dataCheckLimits} from "./sec-data-check";
import type {SecFundamentals} from "./sec-fundamentals";

const ok:SecFundamentals={revenue:1e9,revenuePrior:9e8,netIncome:1e8,operatingCashFlow:1.5e8,capex:5e7,dilutedShares:1e8,assets:2e9,liabilities:1.2e9,equity:8e8,currentAssets:6e8,currentLiabilities:3e8};
describe("SEC figures data check",()=>{
 it("passes normal figures",()=>{
  expect(impossibleReasons(ok)).toEqual([]);
  expect(suspectReasons(ok)).toEqual([]);
 });
 it("finds identity breaks and unit-style jumps",()=>{
  expect(impossibleReasons({...ok,currentAssets:3e9})).toEqual(["current assets above total assets"]);
  expect(suspectReasons({...ok,revenue:9e11})).toContain("revenue changed more than 20 times in a year");
  expect(suspectReasons({...ok,netIncome:3e10})).toContain("net income more than 20 times revenue");
  expect(suspectReasons({...ok,dilutedShares:500})).toContain("unusual share count");
 });
 it("accepts only verdict codes from the model",()=>{
  expect(parseCheck({response:'{"v":[{"i":1,"s":2},{"i":2,"s":0}]}'},2)).toEqual(new Map([[1,2],[2,0]]));
  expect(parseCheck({response:'{"v":[{"i":1,"s":"error"}]}'},1)).toBeNull();
  expect(parseCheck({response:'{"v":[{"i":4,"s":1}]}'},2)).toBeNull();
  expect(parseCheck("no json",1)).toBeNull();
 });
 it("holds back impossible rows even without the model, and keeps suspects visible",async()=>{
  const checks=await runDataCheck({A:{...ok,currentAssets:3e9},B:{...ok,netIncome:3e10},C:ok});
  expect(checks.A.verdict).toBe("likely-error");
  expect(checks.B.verdict).toBe("unchecked");
  expect(checks.C).toBeUndefined();
  expect(heldBack(checks.A)).toBe(true);
  expect(heldBack(checks.B)).toBe(false);
 });
 it("applies model verdicts in one bounded call, largest companies first",async()=>{
  const rows=Object.fromEntries(Array.from({length:30},(_,i)=>["T"+String(i).padStart(2,"0"),{...ok,revenue:1e6*(i+1),netIncome:1e9*(i+1)}]));
  const run=vi.fn(async()=>({response:JSON.stringify({v:Array.from({length:25},(_,i)=>({i:i+1,s:i===0?2:0}))})}));
  const checks=await runDataCheck(rows,{run});
  expect(run).toHaveBeenCalledTimes(1);
  const request=(run.mock.calls[0] as unknown[])[1] as ReturnType<typeof checkRequest>;
  expect(String(request.messages[1].content).split("\n")).toHaveLength(dataCheckLimits.maxRows);
  expect(checks.T29.verdict).toBe("likely-error");
  expect(checks.T28.verdict).toBe("plausible");
  expect(checks.T00.verdict).toBe("unchecked");
 });
 it("keeps figures visible when the model fails",async()=>{
  const checks=await runDataCheck({B:{...ok,netIncome:3e10}},{run:async()=>{throw Error("quota");}});
  expect(checks.B.verdict).toBe("unchecked");
 });
});
