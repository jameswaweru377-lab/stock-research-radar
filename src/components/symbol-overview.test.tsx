import { describe,it,expect } from "vitest";
import { financialSeries,seasonalSeries } from "./symbol-overview";
import type { ChartBar } from "../lib/market/chart-intervals";
const bar=(timestamp:string,close:number):ChartBar=>({timestamp,close,open:close,high:close,low:close,volume:1});
describe("symbol overview evidence",()=>{
 it("never substitutes missing financial periods",()=>expect(financialSeries({},false)).toEqual([]));
 it("omits incomplete calendar-year starts and normalizes observed January closes",()=>{
 const rows=seasonalSeries([bar("2024-06-01",100),bar("2024-12-31",200),bar("2025-01-03",100),bar("2025-03-03",110)]);
 expect(rows.map(r=>r.year)).toEqual(["2025"]);expect(rows[0].points[1].change).toBeCloseTo(10);
 });
});
