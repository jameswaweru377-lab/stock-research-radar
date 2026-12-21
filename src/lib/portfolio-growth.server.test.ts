import {expect,it,vi} from "vitest";
import {enrichSnowflakeAnnual} from "./portfolio-growth.server";
import {portfolioSnowflake,type SnowflakeEvidence} from "./portfolio-snowflake";
import type {AnnualFilingGrowth} from "./sec/annual-growth";

const issuer=(n:number,growth:number|null)=>({issuer:String(n).padStart(10,"0"),value:28,growth,profitability:66,health:74});
const fixture:SnowflakeEvidence={session:"2026-12-18",generatedAt:"2026-12-18T22:00:00Z",source:"synthetic",fiscalYear:"CY2025",balanceSheet:"CY2025Q4I",fundamentalsFetchedAt:null,
 issuers:{AAA:issuer(1,null),BBB:issuer(2,50),CCC:issuer(3,null)},
 reasons:{AAA:{growth:"sales-missing"},CCC:{growth:"fact-quality-hold"},DDD:{growth:"issuer-unverified"}}};
const annual:AnnualFilingGrowth={changePercent:12.5,years:1,latestEnd:"2026-07-03",priorEnd:"2025-06-27",filed:"2026-08-20",longYear:true,sourceUrl:"https://www.sec.gov/Archives/edgar/data/1/000000000126000006/demo.htm"};
const rows=[
 {account:"Demo",label:"AAA",shares:"1",valueCents:166},
 {account:"Demo",label:"BBB",shares:"10",valueCents:531},
 {account:"Demo2",label:"CCC",shares:"1",valueCents:100},
 {account:"Demo2",label:"Unknown label",shares:"1",valueCents:203},
];
it("fills only eligible growth, preserves all other axes, and raises usable coverage without changing the cutoff",async()=>{
 const load=vi.fn(async(...args:[string,string])=>{void args;return {growth:annual,profitability:null};});
 const newResult=await enrichSnowflakeAnnual(fixture,["AAA","BBB","CCC","DDD"],load);
 expect(load.mock.calls).toEqual([["0000000001","AAA"]]);
 expect(newResult.issuers.AAA).toEqual({...fixture.issuers.AAA,growth:75});
 expect(newResult.growthFilings?.AAA).toEqual(annual);
 expect(fixture.issuers.AAA.growth).toBeNull();
 const oldPortfolio=portfolioSnowflake(rows,fixture.issuers),newPortfolio=portfolioSnowflake(rows,newResult.issuers);
 expect(oldPortfolio.axes.growth).toMatchObject({coverage:.531,score:null});
 expect(newPortfolio.axes.growth).toMatchObject({coverage:.697,score:expect.any(Number)});
 for(const axis of ["value","profitability","health","diversification"] as const)expect(newPortfolio.axes[axis]).toEqual(oldPortfolio.axes[axis]);
});
it("bounds requests to four verified issuers and leaves unavailable fallbacks incomplete",async()=>{
 const tickers=["AAA","BBB","CCC","DDD","EEE","FFF"];
 const e:SnowflakeEvidence={...fixture,issuers:Object.fromEntries(tickers.map((t,i)=>[t,issuer(i+1,null)])),reasons:Object.fromEntries(tickers.map(t=>[t,{growth:"sales-missing"}]))};
 const load=vi.fn(async(_cik:string,_symbol:string)=>{void _cik;void _symbol;throw Error("SEC unavailable");});
 expect(await enrichSnowflakeAnnual(e,tickers,load)).toEqual(e);
 expect(load).toHaveBeenCalledTimes(4);
});
it("never requests a security outside the owner-scoped symbol set",async()=>{
 const load=vi.fn(async(...args:[string,string])=>{void args;return {growth:annual,profitability:null};});
 expect(await enrichSnowflakeAnnual(fixture,["BBB"],load)).toEqual(fixture);
 expect(load).not.toHaveBeenCalled();
});
it("fills profitability without replacing existing Value or substituting for held-back data",async()=>{
 const e:SnowflakeEvidence={...fixture,issuers:{...fixture.issuers,AAA:{...fixture.issuers.AAA,profitability:null},CCC:{...fixture.issuers.CCC,profitability:null}},
  reasons:{AAA:{growth:"sales-missing",profitability:"cash-flow-missing"},CCC:{profitability:"fact-quality-hold"}}};
 const {latestEnd,filed,sourceUrl,longYear}=annual;
 const profitability={netMargin:10,fcfMargin:20,latestEnd,filed,sourceUrl,longYear,capexBasis:"property-and-equipment" as const};
 const load=vi.fn(async(_cik:string,_symbol:string)=>{void _cik;void _symbol;return {growth:annual,profitability};});
 const result=await enrichSnowflakeAnnual(e,["AAA","BBB","CCC"],load);
 expect(load).toHaveBeenCalledTimes(1);
 expect(result.issuers.AAA).toMatchObject({value:28,growth:75,profitability:80,health:74});
 expect(result.issuers.CCC.profitability).toBeNull();
 expect(result.profitabilityFilings?.AAA).toBe(profitability);
 expect(portfolioSnowflake(rows,e.issuers).axes.profitability).toMatchObject({coverage:.531,score:null});
 expect(portfolioSnowflake(rows,result.issuers).axes.profitability).toMatchObject({coverage:.697,score:expect.any(Number)});
});

it("fills a missing balance sheet from the annual filing in comparable industries only",async()=>{
 const balance={liabilitiesToAssets:.75,currentRatio:.8,balanceDate:"2026-05-31",filed:"2026-06-20",sourceUrl:"https://www.sec.gov/Archives/edgar/data/1/000000000126000006/demo.htm"};
 const input:SnowflakeEvidence={...fixture,issuers:{AAA:{...issuer(1,50),health:null},BBB:{...issuer(2,50),health:null},CCC:{...issuer(3,50),health:null}},
  reasons:{AAA:{health:"balance-missing"},BBB:{health:"health-incompatible"},CCC:{health:"balance-stale"}}};
 const load=vi.fn(async()=>({growth:null,profitability:null,health:balance}));
 const result=await enrichSnowflakeAnnual(input,["AAA","BBB","CCC"],load);
 expect(load.mock.calls).toEqual([["0000000001","AAA"]]);
 // (100 - 125 x 0.75 = 6.25, and 50 x 0.8 = 40) / 2
 expect(result.issuers.AAA.health).toBe(23.125);
 expect(result.healthFilings).toEqual({AAA:balance});
 expect(result.issuers.BBB.health).toBeNull();
 expect(result.issuers.CCC.health).toBeNull();
 const none=await enrichSnowflakeAnnual(input,["AAA"],async()=>({growth:null,profitability:null,health:null}));
 expect(none.issuers.AAA.health).toBeNull();
 expect(none.healthFilings).toBeUndefined();
});

it("tries a balance sheet for holdings missing from the calendar-year frames",async()=>{
 const balance={liabilitiesToAssets:.5,currentRatio:2,balanceDate:"2025-12-31",filed:"2026-03-20",sourceUrl:"https://www.sec.gov/Archives/edgar/data/1/000000000126000006/demo.htm"};
 const input:SnowflakeEvidence={...fixture,issuers:{AAA:{...issuer(1,null),value:null,profitability:null,health:null}},
  reasons:{AAA:{value:"fact-row-missing",growth:"fact-row-missing",profitability:"fact-row-missing",health:"fact-row-missing"}}};
 const load=vi.fn(async()=>({growth:null,profitability:null,health:balance}));
 const result=await enrichSnowflakeAnnual(input,["AAA"],load);
 expect(load).toHaveBeenCalledOnce();
 expect(result.issuers.AAA.health).toBe(((100-62.5)+100)/2);
 expect(result.issuers.AAA.growth).toBeNull();
});
