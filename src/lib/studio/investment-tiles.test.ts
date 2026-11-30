import {describe,it,expect} from "vitest";
import {sizeInvestmentTiles} from "./investment-tiles";
describe("My Investment squarified treemap",()=>{
 it("fills the fixed parent rectangle without overlaps or overflow",()=>{
  const input=Array.from({length:19},(_,i)=>({symbol:"S"+i,change:[15,14,7,5,1.4,.2,-.35,-1,-3,-8,-15,null,0,2,4,-2,9,-5,3][i]}));
  const result=sizeInvestmentTiles(input);
  expect(result).toHaveLength(input.length);
  for(const tile of result){expect(tile.x).toBeGreaterThanOrEqual(-.001);expect(tile.y).toBeGreaterThanOrEqual(-.001);expect(tile.x+tile.width).toBeLessThanOrEqual(100.001);expect(tile.y+tile.height).toBeLessThanOrEqual(100.001);expect(tile.width).toBeGreaterThan(0);expect(tile.height).toBeGreaterThan(0);}
  for(let i=0;i<result.length;i++)for(let j=i+1;j<result.length;j++){
   const a=result[i],b=result[j],overlapX=Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x),overlapY=Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y);
   expect(overlapX>0.001&&overlapY>0.001).toBe(false);
  }
  expect(result.reduce((sum,t)=>sum+t.areaPercent,0)).toBeCloseTo(100,2);
 });
 it("gives stronger gainers more area without collapsing losers into slivers",()=>{
  const result=sizeInvestmentTiles([{symbol:"GAIN15",change:15},{symbol:"GAIN7",change:7},{symbol:"FLAT",change:0},{symbol:"LOSS7",change:-7},{symbol:"LOSS15",change:-15}]);
  const bySymbol=new Map(result.map(t=>[t.tile.symbol,t.areaPercent]));
  expect(bySymbol.get("GAIN15")).toBeGreaterThan(bySymbol.get("GAIN7")!);
  expect(bySymbol.get("GAIN7")).toBeGreaterThan(bySymbol.get("FLAT")!);
  expect(bySymbol.get("FLAT")).toBeGreaterThan(bySymbol.get("LOSS7")!);
  expect(bySymbol.get("LOSS7")).toBeGreaterThan(bySymbol.get("LOSS15")!);
  expect(bySymbol.get("LOSS15")).toBeGreaterThan(5);
 });
 it("keeps unavailable prices visible",()=>{
  const result=sizeInvestmentTiles([{change:0},{change:null}]);
  expect(result.every(t=>t.areaPercent>0)).toBe(true);
 });
 it("returns an empty layout for no holdings",()=>expect(sizeInvestmentTiles([])).toEqual([]));
});
