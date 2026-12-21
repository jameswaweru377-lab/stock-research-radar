import {describe,expect,it} from "vitest";
import {isStudioSnapshot} from "./validate-snapshot";

const reading={
 liveExecution:false,generatedAt:"2026-12-18T21:00:00Z",summary:"Completed session",
 market:{performance:{points:[],returns:{}}},
 companies:[],news:{items:[]},report:{bullets:[]}
};
describe("studio snapshot boundary",()=>{
 it("accepts the existing research-only snapshot envelope",()=>{
  expect(isStudioSnapshot(reading)).toBe(true);
 });
 it("rejects live execution, invalid dates and missing evidence",()=>{
  expect(isStudioSnapshot({...reading,liveExecution:true})).toBe(false);
  expect(isStudioSnapshot({...reading,generatedAt:"invalid"})).toBe(false);
  expect(isStudioSnapshot({...reading,companies:[{}]})).toBe(false);
  expect(isStudioSnapshot({...reading,news:{items:[{}]}})).toBe(false);
 });
});
