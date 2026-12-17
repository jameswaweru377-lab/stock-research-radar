import { describe, expect, it } from "vitest";
import { companyBlurb } from "./company-blurb";

describe("companyBlurb", () => {
  it("uses only the facts given", () => {
    const text = companyBlurb({ name: "Acme", sector: "Healthcare", industry: "Pharmaceutical preparations", exchange: "NASDAQ", size: "Large", move: 1.234,
      facts: [{ label: "Revenue (FY)", value: "$5.2B" }, { label: "Net income (FY)", value: "$1.1B" }] });
    expect(text).toContain("large company in pharmaceutical preparations");
    expect(text).toContain("sold about $5.2B");
    expect(text).toContain("earned $1.1B in profit");
    expect(text).toContain("up 1.23%");
  });
  it("says so when sales are unknown and does not invent them", () => {
    const text = companyBlurb({ name: "Acme", size: "—", facts: [], move: null });
    expect(text).toContain("not available yet");
    expect(text).not.toContain("Today");
  });
  it("reports a loss", () => {
    expect(companyBlurb({ name: "A", size: "Tiny", move: -2, facts: [{ label: "Net income (FY)", value: "-$3M" }] })).toContain("lost $3M");
  });
});
