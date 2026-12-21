import {expect,it} from "vitest";
import {enrichSnowflakeValue} from "./portfolio-value.server";
import {portfolioSnowflake,type SnowflakeEvidence} from "./portfolio-snowflake";
import type {Holding} from "./personal-holdings";
const row=(n:number,close:number)=>({symbol:"C"+n,issuer:String(n).padStart(10,"0"),close});
const [focal,...peers]=[row(1,40),row(2,20),row(3,40),row(4,60)];
const base=(n:number,value:number|null)=>({issuer:row(n,0).issuer,value,growth:null,profitability:null,health:null});
const evidence:SnowflakeEvidence={session:"2026-12-18",generatedAt:"",source:"fixture",fiscalYear:"CY2025",balanceSheet:null,fundamentalsFetchedAt:null,
 issuers:{C1:base(1,null),C8:base(8,80)},valueCandidates:{C1:{focal,peers}}};
const annual={eps:2,latestEnd:"2026-07-03",filed:"2026-08-01",sourceUrl:"https://www.sec.gov/fixture"};
const holding=(label:string,valueCents:number)=>({label,valueCents} as Holding);
it("fills only the missing value using three comparable full-year peer EPS values and clears the unchanged coverage threshold",async()=>{
 const scored=await enrichSnowflakeValue(evidence,async(_cik,_symbol,cutoff)=>{
  expect(cutoff).toBe(Date.parse("2026-12-18T00:00:00Z"));
  return annual;
 });
 expect(scored.issuers.C1.value).toBe(50);
 expect(scored.issuers.C8).toEqual(evidence.issuers.C8);
 expect(scored.valueFilings?.C1.peers.map(x=>x.symbol)).toEqual(["C2","C3","C4"]);
 const holdings=[holding("C1",17),holding("C8",46),holding("not verified",37)];
 expect(portfolioSnowflake(holdings,evidence.issuers).axes.value).toMatchObject({coverage:.46,score:null});
 expect(portfolioSnowflake(holdings,scored.issuers).axes.value).toMatchObject({coverage:.63});
});
it("requires all three valid peer filings and refuses old periods and duplicate peers",async()=>{
 const bad=await enrichSnowflakeValue(evidence,async(_id,symbol)=>symbol==="C4"?{...annual,latestEnd:"2025-12-31"}:annual);
 expect(bad.issuers.C1.value).toBeNull();
 const duplicate=await enrichSnowflakeValue({...evidence,valueCandidates:{C1:{focal,peers:[peers[0],peers[0],peers[1]]}}},async()=>annual);
 expect(duplicate.issuers.C1.value).toBeNull();
});
