import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CompanyInsightView } from "./stock-insight";
import type { CompanyResearch } from "../lib/studio/types";

const at = "2026-11-28T06:00:00Z";
const company: CompanyResearch = {
  symbol: "ANF", name: "Abercrombie & Fitch", sector: "Consumer discretionary", industry: "Apparel retail", status: "researched", score: 81,
  performance: {
    symbol: "ANF", status: "ok", source: "Alpaca IEX daily", asOf: "2026-11-27", retrievedAt: at, adjustmentMethod: "split",
    latestClose: 20, returns: { "1d": 1, "1w": 2, "1m": 3, "3m": 5, "6m": 8, "1y": 12 }, points: [], sma20: 20, sma50: 19, sma200: 18, volatility: 17, relativeVolume: 1, reason: null,
  },
  fundamentals: {
    symbol: "ANF", status: "ok", source: "SEC EDGAR", asOf: "2026-01-31", retrievedAt: at, financialHealth: "Healthy", valuation: "Mid-range multiple",
    financialScore: 80, growthScore: 82, valuationScore: 76, revenueGrowth: 8, profitGrowth: 6, freeCashFlow: 1e7, debtToAssets: 12, pe: 14, reasons: [], cautions: [], coverage: 1,
  },
  reasons: ["Positive cash flow"], cautions: ["Review consumer demand"],
};

describe("company research insight", () => {
  it("renders the supported research priority, reasons, cautions and evidence dates", () => {
    const markup = renderToStaticMarkup(<CompanyInsightView company={company} generatedAt={at} newsCheckedAt={at} state="done" />);
    expect(markup).toContain("81/100");
    expect(markup).toContain("Evidence: Exploratory");
    expect(markup).toContain("Healthy");
    expect(markup).toContain("Mid-range multiple");
    expect(markup).toContain("Positive cash flow");
    expect(markup).toContain("Review consumer demand");
    expect(markup).toContain("2026-01-31");
    expect(markup).toContain("2026-11-27");
    expect(markup).toContain("not a buy or sell signal");
  });
  it("never shows a score for a flagged, insufficient or missing assessment", () => {
    const flagged = renderToStaticMarkup(<CompanyInsightView company={{ ...company, status: "under-review" }} generatedAt={at} newsCheckedAt={at} state="done" />);
    expect(flagged).toContain("Under review");
    expect(flagged).not.toContain("81/100");
    const missing = renderToStaticMarkup(<CompanyInsightView company={null} generatedAt={null} newsCheckedAt={null} state="error" />);
    expect(missing).toContain("Company assessment unavailable");
    expect(missing).not.toContain("0/100");
  });
});

it("shows the detailed methodology inside the company assessment", () => {
  const assessed: CompanyResearch = {...company, methodology:{version:"durable-v2.1",components:{financialHealth:80,growth:82,valuation:76,trend:70,risk:75},forwardEvidence:"unassessed",confidence:"moderate",catalysts:[{title:"Earnings call",scheduledAt:at,url:"https://example.com/earnings"}]}};
  const markup = renderToStaticMarkup(<CompanyInsightView company={assessed} generatedAt={at} newsCheckedAt={at} state="done"/>);
  expect(markup).toContain("Score breakdown");
  expect(markup).toContain("Growth 82/100");
  expect(markup).toContain("Earnings call");
  const flagged = renderToStaticMarkup(<CompanyInsightView company={{...assessed,status:"under-review"}} generatedAt={at} newsCheckedAt={at} state="done"/>);
  expect(flagged).not.toContain("Growth 82/100");
});
