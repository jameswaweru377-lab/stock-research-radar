import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BankAnalysisView, FilingDiligenceView } from "./bank-analysis";
import { deriveBankAnalysis, deriveFilingDiligence } from "../lib/studio/bank-analysis";

describe("bank-specific evidence display", () => {
  it("shows explicit unavailable values, source caveats and no rating", () => {
    const result = deriveBankAnalysis("JPM", { status: "unavailable", reason: "no connection" });
    const markup = renderToStaticMarkup(<BankAnalysisView evidence={result}/>);
    expect(markup).toContain("Bank-specific evidence");
    expect(markup).toContain("Common equity Tier 1 ratio");
    expect(markup).toContain("Provision for credit losses");
    expect(markup).toContain("Unavailable");
    expect(markup).toContain("Not scored");
    expect(markup).not.toContain("0.00%");
  });

  it("links reported observations and includes duration, filing provenance and exact tag", () => {
    const result = deriveBankAnalysis("JPM", { status: "unavailable", reason: "no connection" });
    result.metrics[0] = {
      ...result.metrics[0], status:"reported", value:13.5, periodEnd:"2026-09-30", filed:"2026-10-30", form:"10-Q",
      sourceUrl:"https://www.sec.gov/Archives/edgar/data/19617/000001961726000001/", tag:"CommonEquityTierOneCapitalRatio",
    };
    result.metrics.find(metric=>metric.id==="creditProvision")!.periodStart="2026-07-01";
    const markup = renderToStaticMarkup(<BankAnalysisView evidence={result}/>);
    expect(markup).toContain("13.5%");
    expect(markup).toContain("2026-09-30");
    expect(markup).toContain("2026-10-30");
    expect(markup).toContain("CommonEquityTierOneCapitalRatio");
    expect(markup).toContain("https://www.sec.gov/Archives/edgar/data/19617/000001961726000001/");
  });

  it("shows filing review topics and links rather than claims that filing text was analysed", () => {
    const result = deriveFilingDiligence("Financials","Diversified banks",{ status:"unavailable",reason:"missing" });
    const markup = renderToStaticMarkup(<FilingDiligenceView evidence={result}/>);
    expect(markup).toContain("Filing review guide");
    expect(markup).toContain("regulatory capital");
    expect(markup).toContain("No eligible recent annual or quarterly filing links");
  });
});
