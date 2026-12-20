import {expect,it} from "vitest";
import {annualFilingGrowth} from "./annual-growth";
import type {SecCompanyFactsPayload,SecSubmissionPayload} from "./types";

const cik="0000000042",now=Date.parse("2026-12-21T00:00:00Z"),accession="0000000042-26-000006";
const fields={accn:accession,filed:"2026-08-20",form:"10-K"};
const pair=[{...fields,start:"2024-06-29",end:"2025-06-27",val:100},{...fields,start:"2025-06-28",end:"2026-07-03",val:145}];
const facts=(rows=pair):SecCompanyFactsPayload=>({cik:42,entityName:"Synthetic company",facts:{"us-gaap":{Revenues:{units:{USD:rows}}}}});
const filing={accessionNumber:[accession],acceptanceDateTime:["2026-08-20T17:30:00Z"],filingDate:[fields.filed],reportDate:[pair[1].end],form:["10-K"],primaryDocument:["example.htm"]};
const sub=(recent=filing):SecSubmissionPayload=>({cik,name:"Synthetic company",tickers:["AAA"],filings:{recent}});

it("takes adjacent annual totals from one verified filing and preserves the 53-week note",()=>{
 expect(annualFilingGrowth(facts(),sub(),cik,"AAA",now)).toMatchObject({changePercent:45,latestEnd:"2026-07-03",priorEnd:"2025-06-27",filed:"2026-08-20",longYear:true,sourceUrl:"https://www.sec.gov/Archives/edgar/data/42/000000004226000006/example.htm"});
});
it("withholds a mismatched issuer, nonlisting, or future acceptance",()=>{
 expect(annualFilingGrowth({...facts(),cik:99},sub(),cik,"AAA",now)).toBeNull();
 expect(annualFilingGrowth(facts(),sub(),cik,"BBB",now)).toBeNull();
 expect(annualFilingGrowth(facts(),sub({...filing,acceptanceDateTime:["2026-12-21T00:00:01Z"]}),cik,"AAA",now)).toBeNull();
});
it("does not mix filings, accept conflicting duplicate facts, or divide by zero",()=>{
 expect(annualFilingGrowth(facts([{...pair[0],accn:"0000000042-25-000005"},pair[1]]),sub(),cik,"AAA",now)).toBeNull();
 expect(annualFilingGrowth(facts([...pair,{...pair[1],val:146}]),sub(),cik,"AAA",now)).toBeNull();
 expect(annualFilingGrowth(facts([{...pair[0],val:0},pair[1]]),sub(),cik,"AAA",now)).toBeNull();
});
it("does not quietly fall back to an older period if the newest annual report lacks a pair",()=>{
 const newer={accessionNumber:[...filing.accessionNumber,"0000000042-26-000007"],acceptanceDateTime:[...filing.acceptanceDateTime,"2026-12-20T12:00:00Z"],filingDate:[...filing.filingDate,"2026-12-20"],reportDate:[...filing.reportDate,"2026-09-30"],form:[...filing.form,"10-K"],primaryDocument:[...filing.primaryDocument,"new.htm"]};
 expect(annualFilingGrowth(facts(),sub(newer),cik,"AAA",now)).toBeNull();
});
