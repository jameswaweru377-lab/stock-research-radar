import { expect, it } from "vitest";
import { businessFundamentals } from "./business-fundamentals";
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
