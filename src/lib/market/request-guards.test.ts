import {describe,expect,it} from "vitest";
import {marketReadOriginAllowed,uniqueRequestCookie} from "./request-guards";
const url="https://example.test/api/market/chart";
describe("shared market read request guards",()=>{
 it.each([{},{"sec-fetch-site":"same-origin"},{"sec-fetch-site":"none"},{origin:"https://example.test"},{"sec-fetch-site":"same-origin",origin:"https://example.test"}])("keeps the established allowed read metadata: %j",headers=>{
  expect(marketReadOriginAllowed(new Request(url,{headers:headers as Record<string,string>}))).toBe(true);
 });
 it.each([{"sec-fetch-site":"cross-site"},{"sec-fetch-site":"same-site"},{"sec-fetch-site":""},{origin:"https://evil.test"},{origin:"null"},{"sec-fetch-site":"same-origin",origin:"https://example.test.evil.test"}])("rejects disallowed read metadata: %j",headers=>{
  expect(marketReadOriginAllowed(new Request(url,{headers:headers as Record<string,string>}))).toBe(false);
 });
 it("matches exactly one cookie, rejecting duplicates and preserving its raw token",()=>{
  const cookie=(value:string)=>uniqueRequestCookie(new Request(url,{headers:{cookie:value}}),"radar-access");
  expect(cookie("other=1; radar-access=a.b.c; unrelated=2")).toBe("a.b.c");
  expect(cookie("radar-access=a.b.c; radar-access=a.b.c")).toBeNull();
  expect(cookie("radar-access=a.b.c; radar-access=x.y.z")).toBeNull();
  expect(cookie("prefix-radar-access=a.b.c")).toBeNull();
  expect(cookie("radar-access=")).toBe("");
  expect(cookie("radar-access=a%2Eb%2Ec")).toBe("a%2Eb%2Ec");
 });
});
