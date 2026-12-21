import {describe,expect,it} from "vitest";
import {createCompletedCache} from "./server-completed-cache";
describe("completed server cache",()=>{
 it("preserves per-entry TTL, including exact expiry and falsy values",()=>{
  const cache=createCompletedCache<string,unknown>(3);
  cache.set("none",null,100,0);cache.set("zero",0,200,0);
  expect(cache.get("none",99)?.value).toBeNull();
  expect(cache.get("none",100)).toBeUndefined();
  expect(cache.get("zero",100)?.value).toBe(0);
  expect(cache.get("zero",200)).toBeUndefined();
 });
 it("keeps the existing insertion-order eviction and replacement behavior",()=>{
  const cache=createCompletedCache<string,number>(2);
  cache.set("one",1,100,0);cache.set("two",2,100,0);
  expect(cache.get("one",0)?.value).toBe(1);
  cache.set("one",3,100,0);cache.set("three",4,100,0);
  expect(cache.get("two",0)).toBeUndefined();
  expect(cache.get("one",0)?.value).toBe(3);
  cache.delete("one");cache.clear();
  expect(cache.get("one",0)).toBeUndefined();expect(cache.get("three",0)).toBeUndefined();
 });
});
