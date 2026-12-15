import {describe,expect,it} from "vitest";
import {selectResearchCandidates,discoveryProfile,candidateBenchmarkMatches} from "./research-candidates";
import type {MarketDiscoveryResult,MarketDiscoveryRow} from "./market-discovery";
import type {SecResearchResult} from "../sec/service";
import type {PerformanceEvidence} from "./types";
const now=new Date("2026-11-29T15:00:00Z");
const row=(symbol:string,cik:string,move:number,overrides:Partial<MarketDiscoveryRow>={}):MarketDiscoveryRow=>({symbol,name:symbol,exchange:"Nasdaq",cik,status:"ok",latestClose:15,retrievedAt:"2026-11-29T14:00:00Z",returnPercent:move,relativePercentPoints:move-1,reason:null,trend:{weekRelative:move/2,monthRelative:move},...overrides});
const rows=[row("NEW1","0000000001",12),row("NEW2","0000000002",9),row("NEW3","0000000003",8),row("NEW4","0000000004",7),row("NEW5","0000000005",6),row("AAPL","0000000006",99),row("PENNY","0000000007",50,{latestClose:4}),row("NEWALT","0000000001",11),row("NOTOK","0000000008",100,{status:"unavailable"})];
const sample={status:"ok",source:"Alpaca SIP daily",adjustmentMethod:"split",currency:"USD",benchmark:"SPY",sampleDate:"2026-11-29",asOf:"2026-11-27",previousSession:"2026-11-25",retrievedAt:"2026-11-29T14:00:00Z",benchmarkReturn:1,rows,reason:null} as MarketDiscoveryResult;
describe("rotating discovery shortlist",()=>{
 it("selects non-curated unique issuers with plausible aligned observations",()=>{
  expect(selectResearchCandidates(sample,now).candidates.map(x=>x.symbol)).toEqual(["NEW1","NEW2","NEW3","NEW4","NEW5"]);
 });
 it("does not admit stale, invalid, partial or inconsistent rows as candidates",()=>{
  expect(selectResearchCandidates({...sample,sampleDate:"2026-11-28"},now).candidates).toHaveLength(0);
  expect(selectResearchCandidates({...sample,status:"unavailable"},now).candidates).toHaveLength(0);
  expect(selectResearchCandidates({...sample,rows:[row("BAD","0000000123",10,{relativePercentPoints:100})]},now).candidates).toHaveLength(0);
 });
 it("requires matching SEC operating issuer and listing before using an industrial rubric",()=>{
  const pool=selectResearchCandidates(sample,now),candidate=pool.candidates[0];
  const sec={status:"ok",symbol:"NEW1",cik:candidate.cik,identity:{entityType:"operating",sic:"3571",sicDescription:"Electronic computers",listings:[{symbol:"NEW1",exchange:"Nasdaq"}]}} as Extract<SecResearchResult,{status:"ok"}>;
  expect(discoveryProfile(candidate,pool,sec)).toMatchObject({sector:"Manufacturing",industry:"Electronic computers",discovery:{sampleDate:"2026-11-29",cik:candidate.cik}});
  expect(discoveryProfile(candidate,pool,{...sec,cik:"0000000009"} as SecResearchResult).sector).toBe("Unclassified");
  expect(discoveryProfile(candidate,pool,{...sec,identity:{...sec.identity!,sic:"6021"}} as SecResearchResult).sector).toBe("Financial services");
 });
 it("rejects a conflicting SPY reference",()=>{
  const p={symbol:"SPY",status:"ok",asOf:"2026-11-27",source:"Alpaca IEX daily",latestClose:10,adjustmentMethod:"split",returns:{"1y":8}} as PerformanceEvidence;
  expect(candidateBenchmarkMatches(p,p)).toBe(true);
  expect(candidateBenchmarkMatches({...p,latestClose:11},p)).toBe(false);
 });
});

it("selects twenty new candidates from the full market, including a durable candidate beyond row forty",()=>{
 const expanded=Array.from({length:40},(_,i)=>row("X"+i,String(i+1).padStart(10,"0"),1,{trend:{weekRelative:1,monthRelative:40-i}}));
 expect(selectResearchCandidates({...sample,rows:expanded},now).candidates).toHaveLength(20);
 expect(selectResearchCandidates({...sample,rows:[...expanded,row("EXTRA","0000000999",1,{trend:{weekRelative:5,monthRelative:50}})]},now).candidates[0]?.symbol).toBe("EXTRA");
});

it("does not allow one-day spikes to displace durable or recovery candidates",()=>{
 const stable=row("STABLE","0000000991",1,{trend:{weekRelative:3,monthRelative:12}});
 const recovery=row("RECOVER","0000000992",0,{trend:{weekRelative:4,monthRelative:-12}});
 const spike=row("SPIKE","0000000993",75,{trend:{weekRelative:80,monthRelative:100}});
 expect(selectResearchCandidates({...sample,rows:[spike,stable,recovery]},now).candidates.map(x=>x.symbol)).toEqual(["STABLE","RECOVER"]);
});


it("admits financially verified full-market issuers independently of positive price momentum, but never bypasses the current price gate",()=>{
 const r=row("MU","0000723125",-3,{trend:{weekRelative:-2,monthRelative:-6}});
 const ledger=[{symbol:"MU",cik:r.cik,attemptedAt:"2026-11-28T12:00:00Z",status:"verified" as const,asOf:"2026-09-30",financialScore:95,growthScore:90,sic:"3674",revenueGrowth:20,profitGrowth:30,freeCashFlow:100,debtToAssets:20}];
 const leaders=Array.from({length:25},(_,i)=>row("Y"+i,String(i+1).padStart(10,"0"),1,{trend:{weekRelative:1,monthRelative:40-i}}));
 expect(selectResearchCandidates({...sample,rows:[...leaders,r]},now,ledger).candidates[0]?.symbol).toBe("MU");
 expect(selectResearchCandidates({...sample,rows:[...leaders,{...r,status:"unavailable"}]},now,ledger).candidates.some(c=>c.symbol==="MU")).toBe(false);
 expect(selectResearchCandidates({...sample,rows:[...leaders,r]},now,[{...ledger[0],cik:"0000009999"}]).candidates[0]?.symbol).not.toBe("MU");
});

it("does not waste new-research slots on recently verified unsupported issuers",()=>{
 const supported=row("SUPPORTED","0000000991",2,{trend:{weekRelative:3,monthRelative:10}});
 const unsupported=row("FUND","0000000992",5,{trend:{weekRelative:4,monthRelative:50}});
 const record={symbol:unsupported.symbol,cik:unsupported.cik,attemptedAt:"2026-11-28T12:00:00Z",status:"unsupported" as const,asOf:null,financialScore:null,growthScore:null,sic:null,revenueGrowth:null,profitGrowth:null,freeCashFlow:null,debtToAssets:null};
 expect(selectResearchCandidates({...sample,rows:[unsupported,supported]},now,[record]).candidates.map(x=>x.symbol)).toEqual(["SUPPORTED"]);
});
