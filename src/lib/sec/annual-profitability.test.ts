import {expect,it} from "vitest";
import {annualFilingProfitability} from "./annual-growth";
import type {SecCompanyFactsPayload,SecSubmissionPayload} from "./types";

const cik="0000000042",now=Date.parse("2026-12-21T00:00:00Z"),accession="0000000042-26-000006";
const start="2025-06-28",end="2026-07-03",filed="2026-08-20",form="10-K";
const row={accn:accession,start,end,filed,form};
const amount=(val:number,override:Partial<typeof row>={})=>({units:{USD:[{...row,val,...override}]}});
const facts:SecCompanyFactsPayload={cik:42,entityName:"Synthetic company",facts:{"us-gaap":{
 Revenues:amount(200),NetIncomeLoss:amount(-10),NetCashProvidedByUsedInOperatingActivities:amount(50),PaymentsToAcquireProductiveAssets:amount(20),
}}};
const recent={accessionNumber:[accession],acceptanceDateTime:[filed+"T17:30:00Z"],filingDate:[filed],reportDate:[end],form:[form],primaryDocument:["example.htm"]};
const sub:SecSubmissionPayload={cik,name:"Synthetic company",tickers:["AAA"],filings:{recent}};
const run=(f=facts,s=sub)=>annualFilingProfitability(f,s,cik,"AAA",now);
const withFacts=(override:Record<string,unknown>)=>({...facts,facts:{"us-gaap":{...facts.facts["us-gaap"],...override}}} as SecCompanyFactsPayload);

it("uses same-filing annual facts; preserves real losses and sources",()=>{
 expect(run()).toMatchObject({netMargin:-5,fcfMargin:15,latestEnd:end,filed,capexBasis:"productive-assets",longYear:true,
  sourceUrl:"https://www.sec.gov/Archives/edgar/data/42/000000004226000006/example.htm"});
});
it("prefers reported property and equipment capex without adding the broader alternative",()=>{
 expect(run(withFacts({PaymentsToAcquirePropertyPlantAndEquipment:amount(10)}))).toMatchObject({fcfMargin:20,capexBasis:"property-and-equipment"});
});
it("never treats missing capex as zero; a verified zero is allowed",()=>{
 expect(run(withFacts({PaymentsToAcquireProductiveAssets:undefined}))).toBeNull();
 expect(run(withFacts({PaymentsToAcquireProductiveAssets:amount(0)}))?.fcfMargin).toBe(25);
});
it("rejects partial years, mixed filings, contradictory facts and unverified ticker or dates",()=>{
 expect(run(withFacts({NetIncomeLoss:amount(10,{start:"2026-01-01"})}))).toBeNull();
 expect(run(withFacts({NetIncomeLoss:amount(10,{accn:"0000000042-25-000005"})}))).toBeNull();
 expect(run(withFacts({NetIncomeLoss:{units:{USD:[{...row,val:3},{...row,val:4}]}}}))).toBeNull();
 expect(run(withFacts({PaymentsToAcquireProductiveAssets:amount(-10)}))).toBeNull();
 expect(run(facts,{...sub,tickers:["BBB"]})).toBeNull();
 expect(run(facts,{...sub,filings:{recent:{...recent,acceptanceDateTime:["2026-12-22T12:00:00Z"]}}})).toBeNull();
});

it("uses consolidated profit less the minority share only when net income isn't reported",()=>{
 const consolidated=withFacts({NetIncomeLoss:undefined,ProfitLoss:amount(-10)});
 expect(run(consolidated)?.netMargin).toBe(-5);
 expect(run(withFacts({NetIncomeLoss:undefined,ProfitLoss:amount(30),NetIncomeLossAttributableToNoncontrollingInterest:amount(10)}))?.netMargin).toBe(10);
 expect(run(withFacts({NetIncomeLoss:undefined,ProfitLoss:amount(30),NetIncomeLossAttributableToNoncontrollingInterest:{units:{USD:[{...row,val:1},{...row,val:2}]}}}))).toBeNull();
 expect(run(withFacts({NetIncomeLoss:undefined}))).toBeNull();
 expect(run(withFacts({ProfitLoss:amount(999)}))?.netMargin).toBe(-5);
});
