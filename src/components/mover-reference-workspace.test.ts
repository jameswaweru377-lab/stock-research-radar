import {describe,it,expect} from "vitest";
import {previewWindowMoves} from "./mover-reference-workspace";
import type {ChartBar} from "../lib/market/chart-intervals";
const bar=(timestamp:string,close:number):ChartBar=>({timestamp,close,open:close,high:close,low:close,volume:1});
describe("Mover selected instrument windows",()=>{
 it("only measures closed bars in the same session",()=>{
  const bars=[bar("2026-12-15T14:29:00Z",80),bar("2026-12-15T14:30:00Z",100),bar("2026-12-15T14:31:00Z",101),bar("2026-12-15T14:32:00Z",102),bar("2026-12-15T14:33:00Z",200)];
  const out=previewWindowMoves(bars,"2026-12-15T14:33:00Z");
  expect(out[1]).toBeCloseTo(100*(102/101-1));expect(out[2]).toBeCloseTo(2);expect(out[10]).toBeUndefined();
 });
 it("leaves missing or old minute data unavailable",()=>{
  expect(previewWindowMoves([],"2026-12-15T14:33:00Z")).toEqual({});
  expect(previewWindowMoves([bar("2026-12-15T14:30:00Z",100)],"2026-12-15T15:00:00Z")).toEqual({});
 });
});
