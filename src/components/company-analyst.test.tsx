import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CompanyAnalystView } from "./company-analyst";
import type { AnalystBrief } from "../lib/studio/analyst";

const brief: AnalystBrief = {
  symbol: "ANF", mode: "deterministic", summary: "Evidence is incomplete.",
  facts: [{ id: "fact-revenue", topic: "revenue", text: "Annual revenue grew 8.0%.", source: "SEC EDGAR, 2025-12-31" }],
  strengths: [],
  cautions: [{ id: "caution-material-news", topic: "material-news", text: "Potential material event needs review.", source: "Alpaca News" }],
  questions: [{ id: "question-material-news", topic: "material-news", text: "Check official filings?", source: "Checklist" }],
};

describe("company analyst", () => {
  it("presents deterministic interpretation, missing evidence, sources and local-only optional setup", () => {
    const markup = renderToStaticMarkup(<CompanyAnalystView brief={brief} />);
    expect(markup).toContain("Deterministic");
    expect(markup).toContain("not a language model");
    expect(markup).toContain("Evidence is incomplete");
    expect(markup).toContain("Annual revenue grew 8.0%");
    expect(markup).toContain("SEC EDGAR, 2025-12-31");
    expect(markup).toContain("Potential material event needs review");
    expect(markup).toContain("Check official filings?");
    expect(markup).toContain("No supported strengths");
    expect(markup).toContain("Export local analyst input");
    expect(markup).toContain("No hosted inference");
  });
});
