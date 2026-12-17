import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { insiderCodeName, insiderRows, insiderSummary, InsiderTable } from "./insider-activity";
import type { InsiderFilingEvidence, InsiderTransaction } from "../lib/sec/insider-filing";

const tx = (id: string, code: string, date: string, shares: string | null, price: string | null, side: "A" | "D"): InsiderTransaction => ({
  id, securityTitle: "Common Stock", sharesOwnedAfter: "1000", directIndirect: "D", natureOfOwnership: null, footnotes: [],
  date, deemedExecutionDate: null, code, transactionFormType: "4", acquiredDisposed: side, shares, pricePerShare: price, equitySwapInvolved: false, transactionTimeliness: null,
});
const filing = (accession: string, filed: string, transactions: InsiderTransaction[], planned = false, status: InsiderFilingEvidence["status"] = "ok"): InsiderFilingEvidence => ({
  status, source: "SEC EDGAR ownership XML", cik: "0001045810", form: "4", filed, reportDate: filed, asOf: filed, accession,
  sourceUrl: "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000001/ownership.xml", retrievedAt: filed + "T12:00:00Z", originalSubmissionDate: null,
  issuerName: "Example", rule10b5OneReported: planned,
  owners: [{ cik: "0000000001", name: "Jane Doe", isDirector: false, isOfficer: true, isTenPercentOwner: false, isOther: false, officerTitle: "Chief Financial Officer" }],
  transactions, holdings: [], derivativeRows: 0, footnoteCount: 0, reason: "",
});

describe("insider trades on stock pages", () => {
  it("names common Form 4 codes in plain words", () => {
    expect(insiderCodeName("P")).toBe("Bought on the market");
    expect(insiderCodeName("F")).toBe("Shares withheld for tax");
    expect(insiderCodeName("Z")).toBe("Code Z");
  });
  it("lists transactions newest first, skips unavailable filings and values only priced rows", () => {
    const rows = insiderRows([
      filing("a", "2026-12-01", [tx("a1", "S", "2026-11-28", "100", "120.5", "D")], true),
      filing("b", "2026-12-10", [tx("b1", "A", "2026-12-08", "50", "0", "A"), tx("b2", "P", "2026-12-09", "10", "100", "A")]),
      filing("c", "2026-12-11", [tx("c1", "P", "2026-12-11", "5", "1", "A")], false, "unavailable"),
    ]);
    expect(rows.map(r => r.id)).toEqual(["b2", "b1", "a1"]);
    expect(rows[0].value).toBe(1000);
    expect(rows[1].value).toBeNull();
    expect(rows[2].planned).toBe(true);
  });
  it("counts only open-market buys and sales", () => {
    const rows = insiderRows([filing("a", "2026-12-01", [tx("a1", "S", "2026-11-28", "100", "120", "D"), tx("a2", "M", "2026-11-28", "100", "10", "A"), tx("a3", "P", "2026-11-29", "10", "100", "A")], true)]);
    expect(insiderSummary(rows)).toEqual({ buys: 1, sales: 1, bought: 1000, sold: 12000, planned: 1 });
  });
  it("renders the table with signed share counts and a summary", () => {
    const rows = insiderRows([filing("a", "2026-12-01", [tx("a1", "S", "2026-11-28", "100", "120", "D")], true)]);
    const html = renderToStaticMarkup(<InsiderTable rows={rows} filings={1}/>);
    expect(html).toContain("Sold on the market");
    expect(html).toContain("−100");
    expect(html).toContain("Pre-arranged plan");
    expect(html).toContain("Chief Financial Officer");
    expect(html).toContain("0 buys");
  });
  it("says so when no open-market trades are in the filings", () => {
    const rows = insiderRows([filing("a", "2026-12-01", [tx("a1", "F", "2026-11-28", "100", "120", "D")])]);
    expect(renderToStaticMarkup(<InsiderTable rows={rows} filings={1}/>)).toContain("No open-market buys or sales");
  });
});
