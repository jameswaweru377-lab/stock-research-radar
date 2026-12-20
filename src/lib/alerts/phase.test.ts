import { describe, expect, it } from "vitest";
import { phaseAlerts } from "./phase";
import type { PhaseChangesFile } from "../market/phase-changes";

const now = new Date("2026-12-15T12:00:00Z");
const file: PhaseChangesFile = { version: 1, fetchedAt: "2026-12-14T03:00:00Z", previousFetchedAt: "2026-12-07T03:00:00Z", fiscalYear: "CY2025", previousFiscalYear: "CY2025", changes: [
  { symbol: "AAA", from: "hyper-growth", to: "operating-leverage", reason: "Revenue grew 12% a year while the operating margin changed +3 pts." },
  { symbol: "BBB", from: "capital-return", to: "decline", reason: "Revenue changed -8% a year over 3 years." },
  { symbol: "BNK", from: "capital-return", to: "decline", reason: "x." },
  { symbol: "ZZZ", from: "startup", to: "hyper-growth", reason: "x." },
] };
const listings = [{ symbol: "AAA", name: "Aaa Corp" }, { symbol: "BBB", name: "Bbb Inc", industry: { sic: "3674" } }, { symbol: "BNK", industry: { sic: "6022" } }];

describe("phase change alerts", () => {
  it("alerts on watchlist moves only, puts decline first and skips banks", () => {
    const rows = phaseAlerts(now, file, ["AAA", "BBB", "BNK"], listings, []);
    expect(rows.map(r => r.symbol)).toEqual(["BBB", "AAA"]);
    expect(rows[0]).toMatchObject({ kind: "watchlist-move", title: "BBB moved into decline", url: "/stocks/BBB?tab=financials", data: { source: "SEC frames", from: "capital-return", to: "decline" } });
    expect(rows[0].body).toContain("Bbb Inc's lifecycle phase moved from capital return to decline");
    expect(rows[0].body).toContain("not a buy or sell signal");
    expect(rows[1].title).toBe("AAA moved to operating leverage");
  });
  it("sends each move once and ignores a stale file", () => {
    const first = phaseAlerts(now, file, ["AAA"], listings, []);
    expect(phaseAlerts(now, file, ["AAA"], listings, [{ symbol: "AAA", kind: "watchlist-move", created_at: now.toISOString(), data: {}, dedupe_key: first[0].dedupe_key }])).toEqual([]);
    expect(phaseAlerts(new Date("2026-12-30T00:00:00Z"), file, ["AAA"], listings, [])).toEqual([]);
    expect(phaseAlerts(now, null, ["AAA"], listings, [])).toEqual([]);
  });
  it("skips a stock whose listing row is missing", () => {
    expect(phaseAlerts(now, file, ["ZZZ"], listings, [])).toEqual([]);
  });
});
