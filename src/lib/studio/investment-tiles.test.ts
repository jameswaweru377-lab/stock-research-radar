import {describe,it,expect} from "vitest";
import {sizeInvestmentTiles} from "./investment-tiles";
describe("My Investment squarified treemap",()=>{
 it("packs every holding into the fixed parent rectangle without overlaps or overflow",()=>{
  const input=Array.from({length:19},(_,i)=>({symbol:"S"+i,change:[14.9,13.5,6.7,5.2,1.4,-.35,-1,-3,-8,-11,null][i%11]}));
  const result=sizeInvestmentTiles(input);
  expect(result).toHaveLength(input.length);
  for(const tile of result){expect(tile.x).toBeGreaterThanOrEqual(-0.001);expect(tile.y).toBeGreaterThanOrEqual(-0.001);expect(tile.x+tile.width).toBeLessThanOrEqual(100.001);expect(tile.y+tile.height).toBeLessThanOrEqual(100.001);expect(tile.width).toBeGreaterThan(0);expect(tile.height).toBeGreaterThan(0);}
  for(let i=0;i<result.length;i++)for(let j=i+1;j<result.length;j++){
   const a=result[i],b=result[j],overlapX=Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x),overlapY=Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y);
   expect(overlapX>0.001&&overlapY>0.001).toBe(false);
  }
  expect(result.reduce((sum,t)=>sum+t.areaPercent,0)).toBeCloseTo(100,2);
 });
 it("allocates more area to stronger positive movers and less area to negative movers",()=>{
  const result=sizeInvestmentTiles([{symbol:"A",change:30},{symbol:"B",change:14},{symbol:"C",change:6},{symbol:"D",change:-3}]);
  const bySymbol=new Map(result.map(t=>[t.tile.symbol,t.areaPercent]));
  expect(bySymbol.get("A")).toBeGreaterThan(bySymbol.get("B")!);
  expect(bySymbol.get("B")).toBeGreaterThan(bySymbol.get("C")!);
  expect(bySymbol.get("C")).toBeGreaterThan(bySymbol.get("D")!);
 });
 it("keeps neutral and unavailable holdings visible with small nonzero areas",()=>{
  const result=sizeInvestmentTiles([{change:0},{change:null}]);
  expect(result.every(t=>t.areaPercent>0)).toBe(true);
 });
 it("returns an empty layout for no holdings",()=>expect(sizeInvestmentTiles([])).toEqual([]));
});
