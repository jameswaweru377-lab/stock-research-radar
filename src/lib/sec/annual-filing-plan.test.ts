import {expect,it} from "vitest";
import {planAnnualFiling} from "./annual-filing-plan";
const now=new Date("2026-11-30T12:00:00Z");
const issuer="0000320193";
const payload={cik:320193,filings:{recent:{form:["10-K/A","10-K","10-K"],filingDate:["2026-11-21","2026-10-30","2025-10-30"],reportDate:["2026-09-30","2026-09-30","2025-09-30"],accessionNumber:["0000320193-26-000003","0000320193-26-000002","0000320193-25-000001"],primaryDocument:["amend.htm","annual.htm","older.htm"]}}};
it("selects the latest unamended annual filing from verified issuer metadata",()=>{
 expect(planAnnualFiling(payload,issuer,now)).toEqual({cik:issuer,form:"10-K",filed:"2026-10-30",reportDate:"2026-09-30",accession:"0000320193-26-000002",url:"https://www.sec.gov/Archives/edgar/data/320193/000032019326000002/annual.htm"});
});
it("rejects wrong issuers, future dates, malformed columns and untrusted file paths",()=>{
 expect(planAnnualFiling({...payload,cik:7},issuer,now)).toBeNull();
 const recent=payload.filings.recent;
 const corrupt={...recent,primaryDocument:["amend.htm","../annual.htm","https://other.test/annual.htm"]};
 expect(planAnnualFiling({...payload,filings:{recent:corrupt}},issuer,now)).toBeNull();
 expect(planAnnualFiling({...payload,filings:{recent:{...recent,filingDate:["2027-01-01"]}}},issuer,now)).toBeNull();
});
