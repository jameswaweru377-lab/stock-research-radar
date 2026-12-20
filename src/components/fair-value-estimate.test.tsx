import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FairValueEstimate } from "./fair-value-estimate";

const mocks = vi.hoisted(() => ({ fairValue: vi.fn() }));
vi.mock("../lib/sec/fair-value", () => ({ fairValue: mocks.fairValue }));
const model = {
  status: "ok", scenarios: [{ label: "Base", growth: 5, discount: 10, perShare: 30 }],
  baseVsPrice: 50, baseFcf: 100, years: ["2025-12-31", "2024-12-31", "2023-12-31"],
  growthBasis: "Growth assumption", terminalGrowth: 2.5, netDebt: 0, shares: 10,
};
const close = { price: 20, date: "2026-12-18", source: "Completed SIP session" as const };

describe("fair value price comparison", () => {
  it("names the dated close and makes the comparison denominator explicit", () => {
    mocks.fairValue.mockReturnValue(model);
    const html = renderToStaticMarkup(<FairValueEstimate history={{}} close={close} asOf="2026-12-18" />);
    expect(html).toContain("Completed SIP session");
    expect(html).toContain('dateTime="2026-12-18"');
    expect(html).toContain("above that close");
    expect(html).toContain("50");
    expect(mocks.fairValue).toHaveBeenLastCalledWith({}, 20, "2026-12-18");
  });

  it("does not compare against an unavailable or mismatched quote", () => {
    mocks.fairValue.mockReturnValue({ ...model, baseVsPrice: null });
    const html = renderToStaticMarkup(<FairValueEstimate history={{}} close={close} asOf="2026-12-19" />);
    expect(mocks.fairValue).toHaveBeenLastCalledWith({}, null, "2026-12-19");
    expect(html).toContain("No verified close for this comparison");
    expect(html).not.toContain("above that close");
  });

  it("keeps an unavailable model unavailable", () => {
    mocks.fairValue.mockReturnValue({ status: "unavailable", reason: "Missing facts." });
    const html = renderToStaticMarkup(<FairValueEstimate history={{}} close={null} asOf="2026-12-18" />);
    expect(html).toContain("Missing facts.");
    expect(html).not.toContain("Base case");
  });
});
