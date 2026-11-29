import { describe, expect, it, vi } from "vitest";
import { getUniversePerformance, getUniverseNews, researchCohorts, refreshStaleUniverseNews } from "./universe";
import type { NewsEvidence, PerformanceEvidence } from "./types";
import { researchSymbols } from "../data/seed";
import { getPerformanceBundle } from "./performance";
import { getNewsEvidence } from "./news";
vi.mock("./performance",()=>({getPerformanceBundle:vi.fn()}));
vi.mock("./news",()=>({getNewsEvidence:vi.fn()}));
const p=(symbol:string,close=100):PerformanceEvidence=>({symbol,status:"ok",source:"Alpaca IEX daily",asOf:"2026-11-27",retrievedAt:"2026-11-29T00:00:00Z",adjustmentMethod:"split",latestClose:close,reason:null,returns:{"1d":1,"1w":1,"1m":1,"3m":1,"6m":1,"1y":1},points:[],sma20:90,sma50:90,sma200:90,volatility:20,relativeVolume:1});
const n=(symbols:string[],material=false):NewsEvidence=>({status:"ok",source:"Alpaca News",retrievedAt:"2026-11-29T00:00:00Z",reason:"Coverage limited.",items:[{id:"provider-1",headline:"Exelixis company development",summary:"",publishedAt:"2026-11-28T12:00:00Z",source:"Test",url:null,category:"corporate",material,symbols}]});
describe("bounded curated universe",()=>{
 it("contains 20 names in two bounded stable cohorts, each including SPY",()=>{
  expect(researchSymbols).toHaveLength(20); expect(researchCohorts).toHaveLength(2);
  for(const cohort of researchCohorts) expect(cohort.length).toBeLessThanOrEqual(15);
  expect(new Set(researchCohorts.flat())).toEqual(new Set([...researchSymbols,"SPY"]));
 });
 it("uses just the required canonical cohort for one symbol, and both for all",async()=>{
  vi.mocked(getPerformanceBundle).mockReset().mockImplementation(async syms=>Object.fromEntries(syms.map(s=>[s,p(s)])));
  const one=await getUniversePerformance(["AAPL"]);
  expect(Object.keys(one)).toEqual(["AAPL"]);expect(getPerformanceBundle).toHaveBeenCalledTimes(1);expect(getPerformanceBundle).toHaveBeenCalledWith(researchCohorts[1]);
  const all=await getUniversePerformance([...researchSymbols,"SPY"]);
  expect(Object.keys(all)).toHaveLength(21);expect(getPerformanceBundle).toHaveBeenCalledTimes(3);
 });
 it("withholds an inconsistent shared market benchmark",async()=>{
  vi.mocked(getPerformanceBundle).mockReset().mockImplementation(async syms=>Object.fromEntries(syms.map(s=>[s,p(s,syms.includes("AAPL")?110:100)])));
  expect((await getUniversePerformance([...researchSymbols,"SPY"])).SPY.status).toBe("unavailable");
 });
 it("merges news across both cohorts, dedupes provider ID and preserves material flags",async()=>{
  vi.mocked(getNewsEvidence).mockReset().mockResolvedValueOnce(n(["EXEL"],true)).mockResolvedValueOnce(n(["AAPL"]));
  const news=await getUniverseNews();
  expect(getNewsEvidence).toHaveBeenCalledTimes(2);expect(news.items).toHaveLength(1);
  expect(news.items[0]).toMatchObject({symbols:["AAPL","EXEL"],material:true});expect(news.status).toBe("ok");
 });
 it("fails closed if one cohort cannot be checked but preserves potential events",async()=>{
  vi.mocked(getNewsEvidence).mockReset().mockResolvedValueOnce(n(["EXEL"],true)).mockRejectedValueOnce(new Error("provider unavailable"));
  const news=await getUniverseNews();expect(news.status).toBe("unavailable");expect(news.items[0].material).toBe(true);
 });
});

describe("shared normalized universe freshness",()=>{
 it("does not call stale cached news current or discard its possible material events",async()=>{
   const {assessUniverseNewsFreshness}=await import("./universe");
   const stale=assessUniverseNewsFreshness(n(["NVDA"],true),new Date("2026-11-29T00:05:01Z"));
   expect(stale.status).toBe("unavailable");
   expect(stale.reason).toMatch(/stale/i);
   expect(stale.items[0].material).toBe(true);
   expect(assessUniverseNewsFreshness(n(["NVDA"]),new Date("2026-11-29T00:01:00Z")).status).toBe("ok");
 });
});

describe("bounded stale-cache recovery",()=>{
 it("refreshes stale cached news once and preserves a genuinely fresh result",async()=>{
  const now=new Date();
  const old={...n(["AAPL"]),retrievedAt:new Date(now.valueOf()-301000).toISOString()};
  const fresh={...n(["AAPL"]),retrievedAt:now.toISOString()};
  const loader=vi.fn().mockResolvedValue(fresh);
  expect((await refreshStaleUniverseNews(old,loader,now)).status).toBe("ok");
  expect(loader).toHaveBeenCalledTimes(1);
  await refreshStaleUniverseNews(fresh,loader,now);
  expect(loader).toHaveBeenCalledTimes(1);
 });
 it("fails closed when a stale cache cannot be refreshed",async()=>{
  const now=new Date();
  const stale={...n(["AAPL"],true),retrievedAt:new Date(now.valueOf()-301000).toISOString()};
  expect(await refreshStaleUniverseNews(stale,vi.fn().mockRejectedValue(Error("provider unavailable")),now)).toMatchObject({status:"unavailable",items:stale.items});
 });
});
