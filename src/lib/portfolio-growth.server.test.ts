import {expect,it,vi} from "vitest";
import {enrichSnowflakeGrowth} from "./portfolio-growth.server";
import {portfolioSnowflake,type SnowflakeEvidence} from "./portfolio-snowflake";
import type {AnnualFilingGrowth} from "./sec/annual-growth";

const issuer=(n:number,growth:number|null)=>({issuer:String(n).padStart(10,"0"),value:28,growth,profitability:66,health:74});
const fixture:SnowflakeEvidence={session:"2026-12-18",generatedAt:"2026-12-18T22:00:00Z",source:"synthetic",fiscalYear:"CY2025",balanceSheet:"CY2025Q4I",fundamentalsFetchedAt:null,
 issuers:{AAA:issuer(1,null),BBB:issuer(2,50),CCC:issuer(3,null)},
 reasons:{AAA:{growth:"sales-missing"},CCC:{growth:"fact-quality-hold"},DDD:{growth:"issuer-unverified"}}};
const annual:AnnualFilingGrowth={changePercent:12.5,latestEnd:"2026-07-03",priorEnd:"2025-06-27",filed:"2026-08-20",longYear:true,sourceUrl:"https://www.sec.gov/Archives/edgar/data/1/000000000126000006/demo.htm"};
const rows=[
 {account:"Demo",label:"AAA",shares:"1",valueCents:166},
 {account:"Demo",label:"BBB",shares:"10",valueCents:531},
 {account:"Demo2",label:"CCC",shares:"1",valueCents:100},
 {account:"Demo2",label:"Unknown label",shares:"1",valueCents:203},
];
it("fills only eligible growth, preserves all other axes, and raises usable coverage without changing the cutoff",async()=>{
 const load=vi.fn(async(...args:[string,string])=>{void args;return annual;});
 const newResult=await enrichSnowflakeGrowth(fixture,["AAA","BBB","CCC","DDD"],load);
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
 expect(await enrichSnowflakeGrowth(e,tickers,load)).toEqual(e);
 expect(load).toHaveBeenCalledTimes(4);
});
it("never requests a security outside the owner-scoped symbol set",async()=>{
 const load=vi.fn(async(...args:[string,string])=>{void args;return annual;});
 expect(await enrichSnowflakeGrowth(fixture,["BBB"],load)).toEqual(fixture);
 expect(load).not.toHaveBeenCalled();
});
