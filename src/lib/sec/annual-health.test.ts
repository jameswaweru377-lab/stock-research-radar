import {expect,it} from "vitest";
import {annualFilingHealth} from "./annual-growth";
import type {SecCompanyFactsPayload,SecSubmissionPayload} from "./types";

const cik="0001341439",now=Date.parse("2026-12-21T00:00:00Z"),accession="0001341439-26-000020";
const end="2026-05-31",filed="2026-06-20",form="10-K";
const point=(val:number,override:Record<string,unknown>={})=>({units:{USD:[{accn:accession,end,filed,form,val,...override}]}});
const facts:SecCompanyFactsPayload={cik:1341439,entityName:"Synthetic fiscal-year filer",facts:{"us-gaap":{
 Assets:point(200),Liabilities:point(150),AssetsCurrent:point(40),LiabilitiesCurrent:point(50),
}}};
const recent={accessionNumber:[accession],acceptanceDateTime:[filed+"T20:05:00Z"],filingDate:[filed],reportDate:[end],form:[form],primaryDocument:["fy26.htm"]};
const sub:SecSubmissionPayload={cik,name:"Synthetic fiscal-year filer",tickers:["ORCL"],filings:{recent}};
const run=(f=facts,s=sub)=>annualFilingHealth(f,s,cik,"ORCL",now);
const withFacts=(override:Record<string,unknown>)=>({...facts,facts:{"us-gaap":{...facts.facts["us-gaap"],...override}}} as SecCompanyFactsPayload);

it("reads all four balance-sheet totals from the same annual filing at its fiscal year end",()=>{
 expect(run()).toEqual({liabilitiesToAssets:.75,currentRatio:.8,balanceDate:end,filed,
  sourceUrl:"https://www.sec.gov/Archives/edgar/data/1341439/000134143926000020/fy26.htm"});
});
it("never derives or zero-fills a missing total",()=>{
 expect(run(withFacts({Liabilities:undefined}))).toBeNull();
 expect(run(withFacts({LiabilitiesCurrent:undefined}))).toBeNull();
 expect(run(withFacts({LiabilitiesCurrent:point(0)}))).toBeNull();
 expect(run(withFacts({Assets:point(0)}))).toBeNull();
});
it("rejects other filings, other dates, durations, contradictions and an unverified ticker",()=>{
 expect(run(withFacts({Liabilities:point(150,{accn:"0001341439-25-000010"})}))).toBeNull();
 expect(run(withFacts({Liabilities:point(150,{end:"2025-11-30"})}))).toBeNull();
 expect(run(withFacts({Liabilities:point(150,{start:"2025-06-01"})}))).toBeNull();
 expect(run(withFacts({Liabilities:{units:{USD:[{accn:accession,end,filed,form,val:150},{accn:accession,end,filed,form,val:151}]}}}))).toBeNull();
 expect(run(facts,{...sub,tickers:["MSFT"]})).toBeNull();
});

it("uses total liabilities and equity less total equity only when no liabilities line is reported and nothing is assumed",()=>{
 const noTotal=withFacts({Liabilities:undefined,LiabilitiesAndStockholdersEquity:point(200),StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest:point(60)});
 expect(run(noTotal)).toMatchObject({liabilitiesToAssets:.7,liabilitiesDerived:true});
 // Parent-only equity is used only when no minority interest is reported.
 const parentOnly=withFacts({Liabilities:undefined,LiabilitiesAndStockholdersEquity:point(200),StockholdersEquity:point(50)});
 expect(run(parentOnly)).toMatchObject({liabilitiesToAssets:.75,liabilitiesDerived:true});
 expect(run(withFacts({Liabilities:undefined,LiabilitiesAndStockholdersEquity:point(200),StockholdersEquity:point(50),MinorityInterest:point(10)}))).toBeNull();
 // Redeemable equity, a total that differs from assets, or missing equity leave it unavailable.
 expect(run(withFacts({Liabilities:undefined,LiabilitiesAndStockholdersEquity:point(200),StockholdersEquity:point(50),TemporaryEquityCarryingAmountAttributableToParent:point(5)}))).toBeNull();
 expect(run(withFacts({Liabilities:undefined,LiabilitiesAndStockholdersEquity:point(201),StockholdersEquity:point(50)}))).toBeNull();
 expect(run(withFacts({Liabilities:undefined,LiabilitiesAndStockholdersEquity:point(200)}))).toBeNull();
 // A reported total is always used as reported.
 expect(run(withFacts({LiabilitiesAndStockholdersEquity:point(200),StockholdersEquity:point(10)}))).not.toHaveProperty("liabilitiesDerived");
});
