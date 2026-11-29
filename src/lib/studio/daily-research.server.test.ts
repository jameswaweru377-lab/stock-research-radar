import { describe,expect,it,vi,beforeEach } from "vitest";
import { getCandidateHistory,getResearchNews } from "./daily-research.server";
import { baselineNewsSymbols } from "./news-scope";
import { getPerformanceBundle } from "./performance";
import { getNewsEvidence } from "./news";
import { getUniverseNews } from "./universe";
import type { CandidatePool } from "./research-candidates";
import type { NewsEvidence,PerformanceEvidence } from "./types";
vi.mock("./performance",()=>({getPerformanceBundle:vi.fn()}));
vi.mock("./news",()=>({getNewsEvidence:vi.fn()}));
vi.mock("./universe",async importOriginal=>({...await importOriginal<typeof import("./universe")>(),getUniverseNews:vi.fn()}));
const now=()=>new Date().toISOString();
const symbols=Array.from({length:20},(_,i)=>"N"+String(i).padStart(2,"0"));
const pool:CandidatePool={sampleDate:"2026-11-29",asOf:"2026-11-27",sampled:40,reason:null,candidates:symbols.map((symbol,i)=>({symbol,cik:String(i+1).padStart(10,"0"),name:symbol,exchange:"NYSE",status:"ok",latestClose:10,retrievedAt:now(),returnPercent:1,relativePercentPoints:0,reason:null}))};
const news=():NewsEvidence=>({status:"ok",source:"Alpaca News",retrievedAt:now(),reason:null,items:[]});
const price=(symbol:string,latestClose=50)=>({symbol,status:"ok",source:"Alpaca IEX daily",asOf:"2026-11-27",latestClose,adjustmentMethod:"split",returns:{"1y":10}} as PerformanceEvidence);
describe("forty-company research data batching",()=>{
 beforeEach(()=>{vi.resetAllMocks();vi.mocked(getUniverseNews).mockResolvedValue(news());});
 it("keeps each provider bundle inside its symbol limit with an aligned SPY",async()=>{
  vi.mocked(getPerformanceBundle).mockImplementation(async group=>Object.fromEntries(group.map(symbol=>[symbol,price(symbol)])));
  const result=await getCandidateHistory(pool);
  expect(Object.keys(result)).toHaveLength(21);
  expect(vi.mocked(getPerformanceBundle).mock.calls.map(args=>args[0].length)).toEqual([11,11]);
  expect(vi.mocked(getPerformanceBundle).mock.calls.every(args=>args[0].includes("SPY"))).toBe(true);
  vi.mocked(getPerformanceBundle).mockClear();
  await getCandidateHistory(pool,true,"N19");
  expect(vi.mocked(getPerformanceBundle)).toHaveBeenCalledTimes(1);
 });
 it("excludes a price group with mismatched SPY evidence",async()=>{
  vi.mocked(getPerformanceBundle).mockImplementation(async group=>Object.fromEntries(group.map(symbol=>[symbol,price(symbol,symbol==="SPY"&&group.includes("N19")?51:50)])));
  const result=await getCandidateHistory(pool);
  expect(Object.keys(result)).toHaveLength(11);
  expect(result.N19).toBeUndefined();
 });
 it("keeps only successful news cohort symbols in the coverage declaration",async()=>{
  vi.mocked(getNewsEvidence).mockImplementation(async group=>group.includes("N19")?{...news(),status:"unavailable"}:news());
  const result=await getResearchNews(Promise.resolve(pool));
  expect(vi.mocked(getNewsEvidence).mock.calls.map(args=>args[0].length)).toEqual([10,10]);
  expect(result.status).toBe("ok");
  expect(result.coveredSymbols).toEqual([...baselineNewsSymbols,...symbols.slice(0,10)]);
  expect(result.reason).toContain("affected candidates are unscored");
 });
});
