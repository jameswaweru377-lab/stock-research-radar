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

import {describe as d2,it as i2,expect as e2} from "vitest";
d2("plain ETF jump",()=>{
 i2("flags a plain ETF up 150% on little trading",()=>{e2(likelyDataError({percentChange:157,price:25.02,turnover:20_000,name:"Corgi Bloomberg 500 ETF"})).toMatch(/plain fund/);});
 i2("leaves a leveraged ETF alone",()=>{e2(likelyDataError({percentChange:70,price:25,turnover:2e6,name:"Tradr 2X Long XNDU Daily ETF"})).toBeNull();});
});
d2("plain fund fall",()=>{
 i2("flags a closed-end fund or ETF down 25% or more on little trading",()=>{
  e2(likelyDataError({percentChange:-31.9,price:36.8,turnover:400_000,name:"KOREA FUND"})).toMatch(/plain fund falling/);
  e2(likelyDataError({percentChange:-34.1,price:21,turnover:50_000,name:"KraneShares Man Buyout Beta Index ETF"})).toMatch(/plain fund falling/);
 });
 i2("leaves well-traded falls, leveraged funds and stocks alone",()=>{
  e2(likelyDataError({percentChange:-30,price:20,turnover:50e6,name:"Some Country ETF"})).toBeNull();
  e2(likelyDataError({percentChange:-40,price:20,turnover:1e6,name:"Direxion Daily 3X Bear ETF"})).toBeNull();
  e2(likelyDataError({percentChange:-53.5,price:2.34,turnover:1e6,name:"EZGO Technologies"})).toBeNull();
 });
});
