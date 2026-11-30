import {describe,it,expect} from "vitest";
import {investmentHeatWeight,layoutInvestmentTreemap} from "./investment-tiles";

describe("Google Finance-style investment treemap",()=>{
 it("gives stronger positive daily movers more area than decliners",()=>{
  expect(investmentHeatWeight(15)).toBeGreaterThan(investmentHeatWeight(5));
  expect(investmentHeatWeight(5)).toBeGreaterThan(investmentHeatWeight(0));
  expect(investmentHeatWeight(0)).toBeGreaterThan(investmentHeatWeight(-5));
  expect(investmentHeatWeight(-5)).toBeGreaterThan(investmentHeatWeight(-15));
 });
 it("packs every holding into the fixed 100 by 100 panel without overlap or gaps",()=>{
  const input=[{symbol:"A",change:30},{symbol:"B",change:12},{symbol:"C",change:3},{symbol:"D",change:-2},{symbol:"E",change:-12},{symbol:"F",change:null}];
  const result=layoutInvestmentTreemap(input);
  expect(result).toHaveLength(input.length);
  expect(result.map(x=>x.tile.symbol)).toEqual(["A","B","C","D","E","F"]);
  expect(result.every(x=>x.rect.x>=0&&x.rect.y>=0&&x.rect.x+x.rect.width<=100.0001&&x.rect.y+x.rect.height<=100.0001)).toBe(true);
  expect(result.reduce((sum,x)=>sum+x.area,0)).toBeCloseTo(1,8);
  expect(result.reduce((sum,x)=>sum+x.rect.width*x.rect.height,0)).toBeCloseTo(10000,4);
 });
 it("returns no rectangles when there are no holdings",()=>{
  expect(layoutInvestmentTreemap([])).toEqual([]);
 });
 it("keeps unavailable and extreme negative movers visible with a minimum area",()=>{
  expect(investmentHeatWeight(null)).toBeGreaterThan(0);
  expect(investmentHeatWeight(-100)).toBeGreaterThan(0);
  expect(investmentHeatWeight(1000)).toBe(investmentHeatWeight(30));
 });
});
