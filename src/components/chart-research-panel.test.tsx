import { describe,expect,it } from "vitest";
import { visibleWatchSymbols } from "./chart-research-panel";
import { periodReturn } from "./symbol-research";
describe("bounded research panel",()=>{
 it("includes the current instrument and only one page of watchlist symbols",()=>{
  const symbols=Array.from({length:60},(_,i)=>"S"+i);
  const visible=visibleWatchSymbols("NVDA",symbols,1);
  expect(visible.length).toBeLessThanOrEqual(30);
  expect(visible).toContain("NVDA");
  expect(visible).toContain("SPY");
  expect(visible).toContain("S24");
  expect(visible).not.toContain("S0");
 });
 it("does not invent historical performance without sufficient history",()=>{
  expect(periodReturn([],"1M")).toBeNull();
 });
});
