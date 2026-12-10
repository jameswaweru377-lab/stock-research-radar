import {describe,it,expect} from "vitest";
import {trendDistance} from "./trend";
const bars=Array.from({length:200},(_,i)=>({timestamp:new Date(Date.UTC(2025,0,i+1)).toISOString(),close:i===199?110:100}));
describe("completed daily trend",()=>{
 it("uses 50 and 200 close averages, with non-directional percent distance",()=>{
  expect(trendDistance(bars,50,"SIP",bars.at(-1)!.timestamp.slice(0,10)).value).toBeCloseTo((110/100.2-1)*100);
  expect(trendDistance(bars,200,"SIP",null).value).toBeCloseTo((110/100.05-1)*100);
 });
 it("rejects insufficient, duplicated or invalid bars and marks older data stale",()=>{
  expect(trendDistance(bars.slice(-49),50,"SIP",null).status).toBe("unavailable");
  expect(trendDistance([...bars.slice(-49),bars.at(-1)!],50,"SIP",null).status).toBe("unavailable");
  expect(trendDistance(bars,50,"SIP","2026-01-01").status).toBe("stale");
 });
});
