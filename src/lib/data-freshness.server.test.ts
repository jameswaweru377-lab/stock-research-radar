import {describe,expect,it,vi} from "vitest";
vi.mock("./studio/score-archive-r2",()=>({archiveBucket:()=>undefined}));
vi.mock("./job-status.server",()=>({currentJobStatus:vi.fn()}));
vi.mock("./exchange-rate.server",()=>({readUsdKes:vi.fn()}));
import {backgroundJobsHealthy,exchangeRateFresh,secFiguresFresh} from "./data-freshness.server";
import {jobSpecs} from "./job-heartbeat";
import {secFramesKey} from "./market/sec-fundamentals";

const now=new Date("2026-12-21T12:00:00Z"),days=(n:number)=>new Date(now.valueOf()-n*86_400_000).toISOString();
const bucket=(fetchedAt?:string)=>({head:vi.fn(async(key:string)=>key===secFramesKey&&fetchedAt!==undefined?{customMetadata:{fetchedAt}}:null)});

describe("backgroundJobsHealthy",()=>{
 it("checks every job and fails only on a problem",async()=>{
  const status=vi.fn(async()=>({state:"online" as const,minutesAgo:1}));
  expect(await backgroundJobsHealthy(now,status)).toBe(true);
  expect(status).toHaveBeenCalledTimes(Object.keys(jobSpecs).length);
  for(const state of ["waiting","off"] as const)expect(await backgroundJobsHealthy(now,async()=>({state,minutesAgo:null}))).toBe(true);
  expect(await backgroundJobsHealthy(now,async job=>({state:job==="movers"?"problem":"online",minutesAgo:1}))).toBe(false);
 });
});
describe("secFiguresFresh",()=>{
 it("passes within nine days and fails when older, missing, undated or future-dated",async()=>{
  expect(await secFiguresFresh(now,bucket(days(8.9)))).toBe(true);
  expect(await secFiguresFresh(now,bucket(days(9.1)))).toBe(false);
  expect(await secFiguresFresh(now,bucket())).toBe(false);
  expect(await secFiguresFresh(now,bucket("not a date"))).toBe(false);
  expect(await secFiguresFresh(now,bucket(days(-1)))).toBe(false);
  expect(await secFiguresFresh(now,undefined)).toBe(false);
 });
});
describe("exchangeRateFresh",()=>{
 it("follows the rate's own stale flag",async()=>{
  const rate={rate:129,updatedAt:days(1),retrievedAt:now.toISOString(),source:"ExchangeRate-API" as const,frequency:"daily" as const};
  expect(await exchangeRateFresh(async()=>({...rate,stale:false}))).toBe(true);
  expect(await exchangeRateFresh(async()=>({...rate,stale:true}))).toBe(false);
 });
});
