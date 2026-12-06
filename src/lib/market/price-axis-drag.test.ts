import {describe,expect,it} from "vitest";
import {dragPriceAxis} from "./price-axis-drag";
describe("manual price-axis scaling",()=>{
 it("expands downward and contracts upward around the midpoint",()=>{
  const b={minT:90,maxT:110};
  const out=dragPriceAxis(b,80,400,false),inside=dragPriceAxis(b,-80,400,false);
  expect(out.maxT-out.minT).toBeGreaterThan(20);expect(inside.maxT-inside.minT).toBeLessThan(20);
  expect((out.minT+out.maxT)/2).toBeCloseTo(100);expect((inside.minT+inside.maxT)/2).toBeCloseTo(100);
 });
 it("keeps small prices and log values finite and positive",()=>{
  expect(dragPriceAxis({minT:.0001,maxT:.0002},1e9,100,false).minT).toBeGreaterThanOrEqual(0);
  const log=dragPriceAxis({minT:Math.log(.0001),maxT:Math.log(.0002)},1e9,100,true);
  expect(Math.exp(log.minT)).toBeGreaterThan(0);expect(Number.isFinite(Math.exp(log.maxT))).toBe(true);
 });
 it("ignores invalid gesture geometry",()=>{const b={minT:1,maxT:2};expect(dragPriceAxis(b,20,0,false)).toEqual(b);expect(dragPriceAxis(b,NaN,30,false)).toEqual(b);});
});
