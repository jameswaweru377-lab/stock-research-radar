import {describe,expect,it} from "vitest";
import {likelyDataError} from "./mover-data-check";

describe("likely data errors on Movers",()=>{
 it("flags moves real stocks almost never make",()=>{
  expect(likelyDataError({percentChange:3656,price:2.1,turnover:40e6})).toMatch(/10×/);
  expect(likelyDataError({percentChange:-97,price:0.5,turnover:90e6})).toMatch(/95%/);
 });
 it("flags big moves on little money or from a near-zero price",()=>{
  expect(likelyDataError({percentChange:420,price:3,turnover:800_000})).toMatch(/under \$5M/);
  expect(likelyDataError({percentChange:350,price:0.3,turnover:50e6})).toMatch(/10 cents/);
  expect(likelyDataError({percentChange:-85,price:1.2,turnover:null})).toMatch(/fall of 80%/);
 });
 it("keeps ordinary and well-traded big moves",()=>{
  expect(likelyDataError({percentChange:45,price:4,turnover:200_000})).toBeNull();
  expect(likelyDataError({percentChange:320,price:6,turnover:250e6})).toBeNull();
  expect(likelyDataError({percentChange:-60,price:2,turnover:1e6})).toBeNull();
 });
});
