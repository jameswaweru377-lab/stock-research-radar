import {describe,expect,it} from "vitest";
import {normalizeInsiderFiling,planInsiderFilings,type InsiderFilingPlan} from "./insider-filing";

const now = new Date("2026-11-30T18:00:00Z");
const checked = now.toISOString();
const original = "0000123456-26-000001";
const accession = "0000123456-26-000002";
function plan(form:InsiderFilingPlan["form"]="4",overrides:Partial<InsiderFilingPlan>={}):InsiderFilingPlan {
 return {cik:"0000123000",accession,form,filed:"2026-11-27",reportDate:"2026-11-25",url:"https://www.sec.gov/Archives/edgar/data/123000/000012345626000002/ownership.xml",...overrides};
}
const common=`<issuer><issuerCik>0000123000</issuerCik><issuerName>Example Issuer</issuerName><issuerTradingSymbol>EXMP</issuerTradingSymbol></issuer>
<reportingOwner><reportingOwnerId><rptOwnerCik>0000123456</rptOwnerCik><rptOwnerName>Example Reporter</rptOwnerName></reportingOwnerId><reportingOwnerAddress><rptOwnerStreet1>NEVER RETURN</rptOwnerStreet1></reportingOwnerAddress><reportingOwnerRelationship><isDirector>1</isDirector><isOfficer>false</isOfficer><isTenPercentOwner>0</isTenPercentOwner><isOther>0</isOther></reportingOwnerRelationship></reportingOwner>`;
const amounts=(code="A")=>`<transactionAmounts><transactionShares><value>124.5000</value></transactionShares><transactionPricePerShare><value>0.0235</value><footnoteId id="F1"/></transactionPricePerShare><transactionAcquiredDisposedCode><value>${code}</value></transactionAcquiredDisposedCode></transactionAmounts>`;
const row=(code="A",txnCode="M")=>`<nonDerivativeTransaction><securityTitle><value>Common Stock</value></securityTitle><transactionDate><value>2026-11-25</value></transactionDate><transactionCoding><transactionFormType>4</transactionFormType><transactionCode>${txnCode}</transactionCode><equitySwapInvolved>0</equitySwapInvolved></transactionCoding>${amounts(code)}<postTransactionAmounts><sharesOwnedFollowingTransaction><value>1000.00</value></sharesOwnedFollowingTransaction></postTransactionAmounts><ownershipNature><directOrIndirectOwnership><value>I</value></directOrIndirectOwnership><natureOfOwnership><value>By trust</value></natureOfOwnership></ownershipNature></nonDerivativeTransaction>`;
const holding=`<nonDerivativeHolding><securityTitle><value>Common Stock</value></securityTitle><postTransactionAmounts><sharesOwnedFollowingTransaction><value>500.5</value></sharesOwnedFollowingTransaction></postTransactionAmounts><ownershipNature><directOrIndirectOwnership><value>D</value></directOrIndirectOwnership></ownershipNature></nonDerivativeHolding>`;
function xml(rows=row(),form="4",extra="",reportDate="2026-11-25"){
 return `<?xml version="1.0" encoding="UTF-8"?>\n<ownershipDocument><documentType>${form}</documentType><periodOfReport>${reportDate}</periodOfReport>${common}${extra}<nonDerivativeTable>${rows}</nonDerivativeTable><derivativeTable><derivativeTransaction/></derivativeTable><footnotes><footnote id="F1">Check issuer filing before interpreting price; not a uniform execution price.</footnote></footnotes></ownershipDocument>`;
}
function submissions(rows:{form:string;accession:string;filed:string;reportDate:string;document:string}[]){return {cik:123000,filings:{recent:{form:rows.map(r=>r.form),accessionNumber:rows.map(r=>r.accession),filingDate:rows.map(r=>r.filed),reportDate:rows.map(r=>r.reportDate),primaryDocument:rows.map(r=>r.document)}}}}
const srow={form:"4",accession,filed:"2026-11-27",reportDate:"2026-11-25",document:"xslF345X05/ownership.xml"};
describe("owner-triggered SEC ownership filing planning",()=>{
 it("uses the validated issuer's submissions metadata and converts known SEC stylesheet paths to raw XML",()=>{
  const result=planInsiderFilings(submissions([srow]),"0000123000",now);
  expect(result.status).toBe("ok"); expect(result.plans).toEqual([plan()]);
  expect(planInsiderFilings({...submissions([srow]),cik:999},"0000123000",now).status).toBe("unavailable");
 });
 it("bounds selection, newest first, retains amendments separately and rejects traversal and conflicting accession metadata",()=>{
  const result=planInsiderFilings(submissions([
   {...srow,accession:original,filed:"2026-11-26",reportDate:"2026-11-24",document:"ownership.xml"},
   {...srow,form:"4/A",accession:"0000123456-26-000003",filed:"2026-11-28"},
   srow,{...srow,accession:"0000123456-26-000004",document:"xslF345X05/../a.xml"},
   {...srow,accession:"0000123456-26-000005",document:"https://evil.example/a.xml"},
  ]),"0000123000",now,100);
  expect(result.status).toBe("partial");expect(result.plans.map(r=>r.form)).toEqual(["4/A","4","4"]);
  expect(result.plans.map(r=>r.accession)).toEqual(["0000123456-26-000003",accession,original]);
  expect(planInsiderFilings(submissions([srow,{...srow,document:"different.xml"}]),"0000123000",now).plans).toEqual([]);
  expect(planInsiderFilings(submissions([srow,{...srow,document:"../bad.xml"}]),"0000123000",now).plans).toEqual([]);
  expect(planInsiderFilings(submissions([srow,{...srow,form:"10-K"}]),"0000123000",now).plans).toEqual([]);
 });
 it("does not select future filed rows or misaligned metadata",()=>{
  expect(planInsiderFilings(submissions([{...srow,filed:"2026-12-01"}]),"0000123000",now).plans).toEqual([]);
  expect(planInsiderFilings({cik:123000,filings:{recent:{form:["4"],accessionNumber:[],filingDate:[],primaryDocument:[]}}},"0000123000",now).status).toBe("unavailable");
 });
});
describe("SEC exact non-derivative filing evidence",()=>{
 it("retains raw codes, exact decimals, filing-level ownership and limitations, not inferred buy/sell labels",()=>{
  const result=normalizeInsiderFiling(xml(row()+holding,"4","<aff10b5One>true</aff10b5One>"),plan(),checked,now);
  expect(result.status).toBe("ok");expect(result.source).toBe("SEC EDGAR ownership XML");
  expect(result.owners).toMatchObject([{name:"Example Reporter",cik:"0000123456",isDirector:true,isOfficer:false}]);
  expect(result.transactions).toMatchObject([{securityTitle:"Common Stock",date:"2026-11-25",code:"M",acquiredDisposed:"A",shares:"124.5000",pricePerShare:"0.0235",sharesOwnedAfter:"1000.00",directIndirect:"I",natureOfOwnership:"By trust",footnotes:["F1"]}]);
  expect(result.holdings).toMatchObject([{securityTitle:"Common Stock",sharesOwnedAfter:"500.5",directIndirect:"D"}]);
  expect(result.derivativeRows).toBe(1);expect(result.footnoteCount).toBe(1);expect(result.rule10b5OneReported).toBe(true);
  expect(JSON.stringify(result)).not.toContain("NEVER RETURN");
  expect(result.asOf).toBe("2026-11-25");expect(result.retrievedAt).toBe(checked);
 });
 it("rejects spoofed plan URLs, mismatched issuer/form/report date, future check timestamps and malformed XML",()=>{
  for(const badPlan of [plan("4",{cik:"0000123001"}),plan("5"),plan("4",{url:"https://evil.example/ownership.xml"}),plan("4",{url:plan().url.replace("000012345626000002","000012345626000001")}),plan("4",{reportDate:"2026-11-24"})]){
   const result=normalizeInsiderFiling(xml(),badPlan,checked,now);expect(result.status).toBe("unavailable");expect(result.transactions).toEqual([]);
  }
  expect(normalizeInsiderFiling(xml(),plan(),"2026-12-01T00:00:00Z",now).status).toBe("unavailable");
  expect(normalizeInsiderFiling(xml().replace("</ownershipDocument>",""),plan(),checked,now).status).toBe("unavailable");
  expect(normalizeInsiderFiling(xml().replace("</issuerCik>","</wrong>"),plan(),checked,now).status).toBe("unavailable");
  expect(normalizeInsiderFiling(xml().replace("</issuerCik>","</issuerCik bad>"),plan(),checked,now).status).toBe("unavailable");
  expect(normalizeInsiderFiling(xml().replace("Example Reporter","&undeclared;"),plan(),checked,now).status).toBe("unavailable");
  expect(normalizeInsiderFiling(xml().replace('id="F1"','id="F1" id="F2"'),plan(),checked,now).status).toBe("unavailable");
  expect(normalizeInsiderFiling(`<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>${xml()}`,plan(),checked,now).status).toBe("unavailable");
 });
 it("keeps amendments as filed, missing prices null, and rejects impossible transaction dates and negative quantities",()=>{
  const amendment=normalizeInsiderFiling(xml(row().replace("<value>0.0235</value>","")+row().replace("2026-11-25","2026-12-01")+row().replace("124.5000","-2"),"4/A","<dateOfOriginalSubmission>2026-11-26</dateOfOriginalSubmission>"),plan("4/A"),checked,now);
  expect(amendment.status).toBe("partial");expect(amendment.originalSubmissionDate).toBe("2026-11-26");expect(amendment.transactions).toHaveLength(1);expect(amendment.transactions[0].pricePerShare).toBeNull();
 });
 it("does not deduplicate identical report rows or assign them to each joint reporting owner",()=>{
  const result=normalizeInsiderFiling(xml(row()+row(),"4",common.slice(common.indexOf("<reportingOwner>" )).replace("0000123456","0000123457").replace("Example Reporter","Second Reporter")),plan(),checked,now);
  expect(result.status).toBe("ok");expect(result.owners).toHaveLength(2);expect(result.transactions).toHaveLength(2);expect(result.transactions[0].id).not.toBe(result.transactions[1].id);
 });
 it("supports Form 3 holdings without inferring absence or institutional totals",()=>{
  const result=normalizeInsiderFiling(xml(holding,"3"),plan("3"),checked,now);
  expect(result.status).toBe("ok");expect(result.holdings).toHaveLength(1);expect(result.transactions).toEqual([]);
 });
});
