import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BusinessFundamentalsCard } from "./business-fundamentals-card";
import type { SecFinancialFact } from "../lib/sec/types";

const secUrl = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000001/";
function fact(metric: string, value: number, fields: Partial<SecFinancialFact> = {}): SecFinancialFact {
 return { metric, label: metric, taxonomy: "us-gaap", tag: metric, unit: "USD", value,
  start: "2025-02-02", end: "2026-01-31", filed: "2026-02-23", form: "10-K", fiscalYear: 2026,
  fiscalPeriod: "FY", accession: null, frame: null, sourceUrl: secUrl, ...fields };
}
it("puts all three readings together and exposes filing dates and calculations", () => {
 const html = renderToStaticMarkup(<BusinessFundamentalsCard retrievedAt="2026-12-20T12:00:00Z" history={{
  revenue: [fact("revenue",120_000_000), fact("revenue",100_000_000,{start:"2024-02-04",end:"2025-02-01"})],
  operatingCashFlow: [fact("operatingCashFlow",9_000_000)],
  capitalExpenditures: [fact("capitalExpenditures",12_000_000)],
  debt: [fact("debt",0,{start:null,end:"2026-10-31",filed:"2026-11-15",form:"10-Q"})],
 }}/>);
 for (const title of ["Business fundamentals","Revenue","Cash generation","Debt and cash"]) expect(html).toContain(title);
 expect(html).toContain("+20% vs. year ended");
 expect(html).toContain(">$0<");
 expect(html).toContain(">-$3M<");
 expect(html).toContain('dateTime="2026-10-31"');
 expect(html).toContain(secUrl);
 expect(html).toContain("How these figures are calculated");
});
it("distinguishes missing data and operating cash from free cash flow", () => {
 const html = renderToStaticMarkup(<BusinessFundamentalsCard retrievedAt="2026-12-20T12:00:00Z"
  history={{operatingCashFlow:[fact("operatingCashFlow",4_000_000)]}}/>);
 expect(html).toContain(">$4M<");
 expect(html).toContain("Operating cash flow only. Free cash flow is unavailable.");
 expect(html).toContain("No complete debt figure");
 expect(html).not.toContain(">$0<");
});
