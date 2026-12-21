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
 it("releases expired entries before they evict unexpired completed values",()=>{
  const cache=createCompletedCache<string,number>(2);
  cache.set("long history",1,10000,0);
  cache.set("expiring chart",2,100,0);
  cache.set("new chart",3,200,100);
  expect(cache.get("long history",100)?.value).toBe(1);
  expect(cache.get("expiring chart",100)).toBeUndefined();
  expect(cache.get("new chart",100)?.value).toBe(3);
 });
 it("does not evict a valid value for a zero-duration replacement and respects clear",()=>{
  const cache=createCompletedCache<string,number>(1);
  cache.set("valid",1,500,0);cache.set("expired",2,0,100);
  expect(cache.get("valid",100)?.value).toBe(1);
  cache.clear();cache.set("new",3,100,100);
  expect(cache.get("new",199)?.value).toBe(3);
  expect(cache.get("new",200)).toBeUndefined();
 });
});
