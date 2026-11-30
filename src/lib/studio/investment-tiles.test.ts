import {describe,it,expect} from "vitest";
import {sizeInvestmentTiles} from "./investment-tiles";
describe("investment heatmap sizing",()=>{
 it("keeps three-across tiles the same height while giving stronger positive moves more width",()=>{
  const result=sizeInvestmentTiles([{symbol:"A",change:30},{symbol:"B",change:10},{symbol:"C",change:-7},{symbol:"D",change:null}]);
  expect(result.map(x=>x.tile.symbol)).toEqual(["A","B","C","D"]);
  expect(result[0].weight).toBe(3);
  expect(result[1].weight).toBeCloseTo(1.6667,3);
  expect(result[2].weight).toBeCloseTo(0.6967,3);
  expect(result[3].weight).toBe(0.8);
 });
 it("keeps negative and unavailable holdings narrower than flat and positive holdings",()=>{
  const weights=new Map(sizeInvestmentTiles([{change:-1},{change:0},{change:null},{change:1}]).map(({tile,weight})=>[tile.change,weight]));
  expect(weights.get(-1)).toBeCloseTo(0.6567,3);
  expect(weights.get(0)).toBe(1);
  expect(weights.get(null)).toBe(0.8);
  expect(weights.get(1)).toBeCloseTo(1.0667,3);
 });
 it("caps the width premium so one extreme mover cannot hide other holdings",()=>{
  expect(sizeInvestmentTiles([{change:300},{change:15}])[0].weight).toBe(3);
 });
});
