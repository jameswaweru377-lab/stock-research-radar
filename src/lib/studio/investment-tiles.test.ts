import {describe,it,expect} from "vitest";
import {sizeInvestmentTiles} from "./investment-tiles";
describe("investment heatmap sizing",()=>{
 it("keeps three-across tiles the same height while giving stronger positive moves more width",()=>{
  const result=sizeInvestmentTiles([{symbol:"A",change:30},{symbol:"B",change:10},{symbol:"C",change:-7},{symbol:"D",change:null}]);
  expect(result.map(x=>x.tile.symbol)).toEqual(["A","B","C","D"]);
  expect(result[0].weight).toBe(3);
  expect(result[1].weight).toBeCloseTo(1.6667,3);
  expect(result[2].weight).toBe(0.7);
  expect(result[3].weight).toBe(1);
 });
 it("keeps negative, flat and unavailable holdings compact",()=>{
  expect(sizeInvestmentTiles([{change:-1},{change:0},{change:null}]).map(x=>x.weight)).toEqual([0.7,0.9,1]);
 });
 it("caps the width premium so one extreme mover cannot hide other holdings",()=>{
  expect(sizeInvestmentTiles([{change:300},{change:15}])[0].weight).toBe(3);
 });
});
