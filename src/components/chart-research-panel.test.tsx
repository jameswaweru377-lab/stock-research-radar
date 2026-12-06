import { describe,expect,it } from "vitest";
import { visibleWatchSymbols } from "./chart-research-panel";
import { periodReturn } from "./symbol-research";
describe("bounded research panel",()=>{
 it("includes only explicitly saved symbols on the requested page",()=>{
  const symbols=Array.from({length:60},(_,i)=>"S"+i);
  const visible=visibleWatchSymbols("NVDA",symbols,1);
  expect(visible.length).toBeLessThanOrEqual(30);
  expect(visible).not.toContain("NVDA");
  expect(visible).not.toContain("SPY");
  expect(visible).toContain("S24");
  expect(visible).not.toContain("S0");
 });
 it("does not invent historical performance without sufficient history",()=>{
  expect(periodReturn([],"1M")).toBeNull();
 });
});
