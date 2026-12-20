import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LifecyclePhaseCard } from "./lifecycle-phase-card";
import type { SecFinancialFact } from "@/lib/sec/types";

const fact = (metric: string, year: number, value: number): SecFinancialFact => ({ metric, label: metric, taxonomy: "us-gaap", tag: "Revenues", unit: "USD", value,
  start: `${year}-01-01`, end: `${year}-12-31`, filed: `${year + 1}-02-20`, form: "10-K", fiscalYear: year, fiscalPeriod: "FY", accession: null, frame: null, sourceUrl: "https://www.sec.gov/" });
const recent = new Date().getUTCFullYear() - 1;
const years = [0, 1, 2, 3].map(i => recent - i);

describe("LifecyclePhaseCard", () => {
  it("says the phase is unclear with too little history and marks no column", () => {
    const html = renderToStaticMarkup(<LifecyclePhaseCard history={{ revenue: [fact("revenue", recent, 100)] }} sic="3570" entityType="operating" symbol="NEW" name="New Co" />);
    expect(html).toContain("Phase unclear: Too little history");
    expect(html).not.toContain("<span>New Co</span>");
  });
  it("shows the phase, its reason and the fiscal years", () => {
    const history = {
      revenue: years.map((y, i) => fact("revenue", y, [1330, 1200, 1100, 1000][i])),
      operatingIncome: years.map((y, i) => fact("operatingIncome", y, [239.4, 192, 132, 100][i])),
    };
    const html = renderToStaticMarkup(<LifecyclePhaseCard history={history} sic="3570" entityType="operating" symbol="TEST" name="Test Co" />);
    expect(html).toContain("Test Co is in the operating leverage phase.");
    expect(html).toContain("Revenue grew +10.0% a year");
    // The name sits only under the current phase, the third of five columns.
    expect(html.indexOf("<span>Test Co</span>")).toBeGreaterThan(-1);
    expect(html).toContain(`${recent}-12-31`);
  });
  it("lists the measures that suit the phase, unavailable without a price", () => {
    const history = {
      revenue: years.map((y, i) => fact("revenue", y, [1330, 1200, 1100, 1000][i])),
      operatingIncome: years.map((y, i) => fact("operatingIncome", y, [239.4, 192, 132, 100][i])),
    };
    const html = renderToStaticMarkup(<LifecyclePhaseCard history={history} sic="3570" entityType="operating" symbol="TEST" name="Test Co" />);
    expect(html).toContain("Measures that suit operating leverage");
    expect(html).toContain("Price to earnings");
    expect(html).toContain("No dated share price.");
  });
  it("says Not labelled for a bank", () => {
    expect(renderToStaticMarkup(<LifecyclePhaseCard history={{}} sic="6022" entityType="operating" symbol="BANK" name="Bank Co" />)).toContain("not placed on the lifecycle chart");
  });
});
