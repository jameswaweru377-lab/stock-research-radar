import {describe,it,expect} from "vitest";
import {calmChartDomain} from "./calm-chart-domain";
describe("calm live chart auto scale",()=>{
 const previous={low:90,high:110};
 it("holds the vertical range across insignificant intrabar updates",()=>{
  expect(calmChartDomain(previous,{low:91,high:111},{low:93,high:109})).toBe(previous);
 });
 it("expands immediately for a wick outside the visible range",()=>{
  expect(calmChartDomain(previous,{low:92,high:115},{low:93,high:112})).toEqual({low:90,high:115});
  expect(calmChartDomain(previous,{low:85,high:108},{low:87,high:107})).toEqual({low:85,high:110});
 });
 it("re-centers materially contracted or expanded ranges, and resets on a fresh viewport",()=>{
  const contracted={low:99,high:105};expect(calmChartDomain(previous,contracted,{low:100,high:104})).toBe(contracted);
  const expanded={low:50,high:120};expect(calmChartDomain(previous,expanded,{low:55,high:115})).toBe(expanded);
  expect(calmChartDomain(null,contracted,{low:100,high:104})).toBe(contracted);
 });
});
