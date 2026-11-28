import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { IssuerEventsPanel, OwnershipPanel } from "./issuer-events";
import { normalizeIssuerEvents, assessShareCounts } from "../lib/sec/events";

const now = new Date("2026-11-29T10:00:00Z");
const stamp = now.toISOString();
const cik = "0000320193";
describe("issuer events presentation", () => {
  it("separates reported events, checked-at provenance and verified upcoming schedule", () => {
    const evidence = normalizeIssuerEvents({ cik, filings: { recent: {
      form: ["8-K"], filingDate: ["2026-11-27"], reportDate: ["2026-11-26"], accessionNumber: ["0000320193-26-000001"], items: ["5.02,2.02"],
    } } }, cik, stamp, now);
    const markup = renderToStaticMarkup(<IssuerEventsPanel symbol="JPM" evidence={evidence} now={now} />);
    expect(markup).toContain("Reported SEC current reports");
    expect(markup).toContain("Leadership, board or executive compensation");
    expect(markup).toContain("2026-11-27");
    expect(markup).toContain("-index.htm");
    expect(markup).toContain("Upcoming announced events");
    expect(markup).toContain("Fourth-quarter 2026 earnings conference call");
    expect(markup).toContain("2027-01-14 13:30 UTC");
    expect(markup).toContain("Manually verified on 2026-11-28");
    expect(markup).toContain("seven days");
    expect(markup).toContain("not live");
  });
  it("never substitutes guessed future events or missing share counts", () => {
    const markup = renderToStaticMarkup(<IssuerEventsPanel symbol="AAPL" now={now} />);
    expect(markup).toContain("No independently verified upcoming dates");
    expect(markup).toContain("Unavailable");
    const ownership = renderToStaticMarkup(<OwnershipPanel />);
    expect(ownership).toContain("Shares outstanding unavailable");
    expect(ownership).toContain("not establish dilution");
  });
  it("shows raw actual-share counts, comparison date and explicit non-dilution qualification", () => {
    const facts = { cik: 320193, facts: { dei: { EntityCommonStockSharesOutstanding: { units: { shares: [
      { end: "2026-10-10", filed: "2026-10-11", val: 1200, accn: "0000320193-26-000001", form: "10-K" },
      { end: "2025-10-11", filed: "2025-10-12", val: 1000, accn: "0000320193-25-000001", form: "10-K" },
    ] } } } } };
    const evidence = assessShareCounts(facts, cik, stamp, now);
    const markup = renderToStaticMarkup(<OwnershipPanel evidence={evidence} />);
    expect(markup).toContain("1,200");
    expect(markup).toContain("1,000");
    expect(markup).toContain("+20.0%");
    expect(markup).toContain("not split-adjusted");
    expect(markup).toContain("does not prove dilution");
    expect(markup).toContain("2025-10-11");
  });
});
