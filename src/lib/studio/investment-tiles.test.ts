import {describe,it,expect} from "vitest";
import {sizeInvestmentTiles} from "./investment-tiles";
describe("investment treemap sizing",()=>{
 it("allocates larger tiles to larger absolute daily moves and packs all holdings",()=>{
  const result=sizeInvestmentTiles([{symbol:"A",change:10},{symbol:"B",change:-7},{symbol:"C",change:3},{symbol:"D",change:null}]);
  expect(result.map(x=>x.tile.symbol)).toEqual(["A","B","C","D"]);
  expect(result.map(x=>x.size)).toEqual(["large","large","medium","small"]);
 });
 it("keeps zero and unavailable moves as compact neutral tiles",()=>{
  expect(sizeInvestmentTiles([{change:0},{change:null}]).map(x=>x.size)).toEqual(["small","small"]);
 });
});
