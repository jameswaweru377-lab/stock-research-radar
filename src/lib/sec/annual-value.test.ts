import {expect,it} from "vitest";
import {annualFilingValue} from "./annual-growth";
import type {SecCompanyFactsPayload,SecSubmissionPayload} from "./types";
const cik="0000000001", symbol="TEST", now=Date.parse("2026-12-18T00:00:00Z"), end="2026-07-03";
const obs={accn:"0000000001-26-000001",form:"10-K",filed:"2026-08-17",start:"2025-06-28",end,val:8};
const facts=(rows=[obs])=>({cik:1,entityName:"Fixture",facts:{"us-gaap":{EarningsPerShareDiluted:{units:{"USD/shares":rows}}}}}) as SecCompanyFactsPayload;
const sub=(tickers=[symbol])=>({cik:1,tickers,filings:{recent:{accessionNumber:[obs.accn],form:[obs.form],acceptanceDateTime:["2026-08-17T20:50:29Z"],filingDate:[obs.filed],reportDate:[end],primaryDocument:["test.htm"]}}}) as SecSubmissionPayload;
it("uses positive USD diluted EPS from the verified latest accepted full-year filing",()=>{
 expect(annualFilingValue(facts(),sub(),cik,symbol,now)).toMatchObject({eps:8,latestEnd:end,filed:obs.filed,sourceUrl:"https://www.sec.gov/Archives/edgar/data/1/000000000126000001/test.htm"});
});
it("rejects loss, wrong issuer or accession, quarterly facts, ambiguous values, multiple tickers and filings not yet available",()=>{
 for(const items of [[{...obs,val:-1}],[{...obs,accn:"0000000001-25-000001"}],[{...obs,start:"2026-04-01"}],[obs,{...obs,val:9}]]){
  expect(annualFilingValue(facts(items),sub(),cik,symbol,now)).toBeNull();
 }
 expect(annualFilingValue(facts(),sub(), "0000000002",symbol,now)).toBeNull();
 expect(annualFilingValue(facts(),sub([symbol,"CLASSB"]),cik,symbol,now)).toBeNull();
 expect(annualFilingValue(facts(),sub(),cik,symbol,Date.parse("2026-08-17T19:00:00Z"))).toBeNull();
});

it("carries a later split hint without normalizing filing EPS",()=>{
 const payload=facts();
 payload.facts!["us-gaap"]!.StockSplitConversionRatio1={units:{"pure":[{...obs,start:undefined,end:"2026-09-01",val:2}]}};
 expect(annualFilingValue(payload,sub(),cik,symbol,now)).toMatchObject({eps:8,splitHints:[{date:"2026-09-01",ratio:2}]});
});
