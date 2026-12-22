import { expect, it } from "vitest";
import { businessFundamentals } from "./business-fundamentals";
import { extractFinancialFactHistory } from "./normalize";
import type { SecFinancialFact } from "./types";

const checked = "2026-12-20T12:00:00Z";
function fact(metric:string,value:number, options:Partial<SecFinancialFact> = {}):SecFinancialFact {
 return {metric,label:metric,taxonomy:"us-gaap",tag:metric,unit:"USD",value,
  start:"2025-02-02",end:"2026-01-31",filed:"2026-02-23",form:"10-K",fiscalYear:2026,fiscalPeriod:"FY",
  accession:null,frame:null,sourceUrl:"https://www.sec.gov/Archives/edgar/data/1045810/000104581026000001/",...options};
}
it("uses adjacent comparable years, matching cash periods, and a separately dated debt balance",()=>{
 const result=businessFundamentals({
  revenue:[fact("revenue",120),fact("revenue",100,{start:"2024-02-04",end:"2025-02-01"})],
  operatingCashFlow:[fact("operatingCashFlow",9)],
  capitalExpenditures:[fact("capitalExpenditures",12)],
  debt:[fact("debt",22,{start:null,end:"2026-10-31",filed:"2026-11-15",form:"10-Q"})],
 },checked);
 expect(result.revenue.growth).toBeCloseTo(20);
 expect(result.cash.free).toBe(-3);
 expect(result.debt.amount).toBe(22);
 expect(result.debt.end).toBe("2026-10-31");
});
it("does not claim growth over a skipped year, different tag, or zero base",()=>{
 const prior={start:"2024-02-04",end:"2025-02-01"};
 for(const previous of [
  fact("revenue",0,prior),
  fact("revenue",100,{...prior,tag:"different"}),
  fact("revenue",100,{start:"2023-02-04",end:"2024-02-03"}),
 ]) expect(businessFundamentals({revenue:[fact("revenue",120),previous]},checked).revenue.growth).toBeNull();
});
it("does not subtract another period or treat absent capex as zero",()=>{
 const result=businessFundamentals({revenue:[fact("revenue",120)],operatingCashFlow:[fact("operatingCashFlow",10)],
  capitalExpenditures:[fact("capitalExpenditures",3,{start:"2024-02-04",end:"2025-02-01"})]},checked);
 expect(result.cash.operating).toBe(10);
 expect(result.cash.free).toBeNull();
});
it("uses the latest balance-sheet date and never reports a lone component as total debt",()=>{
 const newer={start:null,end:"2026-10-31",filed:"2026-11-15",form:"10-Q"} as const;
 const result=businessFundamentals({debt:[fact("debt",22,{start:null})],debtCurrent:[fact("debtCurrent",2,newer)]},checked);
 expect(result.debt.amount).toBeNull();
 expect(result.debt.end).toBe("2026-10-31");
});
it("labels a matched pair as long-term debt only and preserves reported zero",()=>{
 const instant={start:null} as const;
 const result=businessFundamentals({debtCurrent:[fact("debtCurrent",0,{...instant,tag:"LongTermDebtCurrent"})],
  debtNoncurrent:[fact("debtNoncurrent",18,{...instant,tag:"LongTermDebtNoncurrent"})],
  cashAndEquivalents:[fact("cashAndEquivalents",0,instant)]},checked);
 expect(result.debt.amount).toBe(18);
 expect(result.debt.label).toBe("Reported long-term debt");
 expect(result.debt.cash).toBe(0);
});
it("rejects invalid and future filings and leaves conflicting latest observations unavailable",()=>{
 const facts=[fact("revenue",99,{filed:"2026-12-21"}),fact("revenue",99,{start:"2025-02-30"}),
  fact("revenue",120),fact("revenue",130)];
 expect(businessFundamentals({revenue:facts},checked).revenue.amount).toBeNull();
});
it("keeps non-USD and incomplete inputs explicit",()=>{
 const result=businessFundamentals({revenue:[fact("revenue",100,{unit:"CAD"})]},checked);
 expect(result.revenue.amount).toBeNull();
 expect(result.cash.free).toBeNull();
 expect(result.debt.amount).toBeNull();
});

// Public filing values and tags, represented as SEC Company Facts input.
it("preserves NVIDIA's matched current debt tag when an equal zero alias is also filed",()=>{
 const row={end:"2026-10-25",filed:"2026-12-09",form:"10-Q",accn:"0001045810-26-000101"};
 const tags=Object.fromEntries(Object.entries({
  DebtCurrent:0,LongTermDebtCurrent:0,LongTermDebtNoncurrent:32_371_000_000,
  CashAndCashEquivalentsAtCarryingValue:29_089_000_000,
 }).map(([tag,val])=>[tag,{units:{USD:[{...row,val}]}}]));
 const history=extractFinancialFactHistory({cik:1045810,entityName:"NVIDIA CORP",facts:{"us-gaap":tags}},20,new Date(checked));
 expect(history.debtCurrent.map(f=>f.tag)).toEqual(["DebtCurrent","LongTermDebtCurrent"]);
 expect(businessFundamentals(history,checked).debt).toMatchObject({
  amount:32_371_000_000,cash:29_089_000_000,label:"Reported long-term debt",end:"2026-10-25",filed:"2026-12-09",
 });
});
it("continues to show Apple's term debt without adding unrelated short-term borrowing",()=>{
 const fields={start:null,accession:"0000320193-26-000026",end:"2026-09-26",filed:"2026-10-30",sourceUrl:"https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/"};
 const result=businessFundamentals({
  debtCurrent:[fact("debtCurrent",9_906_000_000,{...fields,tag:"LongTermDebtCurrent"})],
  debtNoncurrent:[fact("debtNoncurrent",68_208_000_000,{...fields,tag:"LongTermDebtNoncurrent"})],
  shortTermBorrowings:[fact("shortTermBorrowings",2_000_000_000,{...fields,tag:"ShortTermBorrowings"})],
 },checked);
 expect(result.debt).toMatchObject({amount:78_114_000_000,label:"Reported long-term debt"});
});
it("does not select a tag when current debt aliases disagree",()=>{
 const fields={start:null,accession:"0001045810-26-000001"};
 const result=businessFundamentals({
  debtCurrent:[fact("debtCurrent",0,{...fields,tag:"DebtCurrent"}),fact("debtCurrent",3,{...fields,tag:"LongTermDebtCurrent"})],
  debtNoncurrent:[fact("debtNoncurrent",18,{...fields,tag:"LongTermDebtNoncurrent"})],
 },checked);
 expect(result.debt.amount).toBeNull();
});
it("does not combine components from separate filings on the same day",()=>{
 const result=businessFundamentals({
  debtCurrent:[fact("debtCurrent",0,{start:null,accession:"0001045810-26-000001",tag:"LongTermDebtCurrent"})],
  debtNoncurrent:[fact("debtNoncurrent",18,{start:null,accession:"0001045810-26-000002",tag:"LongTermDebtNoncurrent",
   sourceUrl:"https://www.sec.gov/Archives/edgar/data/1045810/000104581026000002/"})],
 },checked);
 expect(result.debt.amount).toBeNull();
});
it("uses the latest four quarters when they are newer than the annual report",()=>{
 const q=(start:string,end:string,value:number)=>fact("revenue",value,{start,end,filed:end,form:"10-Q",fiscalPeriod:null});
 const result=businessFundamentals({revenue:[
  fact("revenue",100,{start:"2024-02-04",end:"2025-02-01"}),q("2024-02-04","2024-05-04",20),q("2024-05-05","2024-08-03",25),q("2024-08-04","2024-11-02",25),
  fact("revenue",120),q("2025-02-02","2025-05-03",28),q("2025-05-04","2025-08-02",30),q("2025-08-03","2025-11-01",30),
  q("2026-02-01","2026-05-02",40),q("2026-05-03","2026-08-01",45),q("2026-08-02","2026-10-31",50),
 ]},checked);
 // 32 (fourth quarter: 120 - 28 - 30 - 30) + 40 + 45 + 50 = 167, against 30 + 28 + 30 + 30 = 118 a year earlier.
 expect(result.revenue).toMatchObject({basis:"four-quarters",amount:167,end:"2026-10-31",comparisonEnd:"2025-11-01"});
 expect(result.revenue.growth).toBeCloseTo((167/118-1)*100);
});
