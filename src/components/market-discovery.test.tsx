import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MarketDiscovery } from "./market-discovery";
import type { MarketDiscoveryResult } from "../lib/studio/market-discovery";
const result: MarketDiscoveryResult = {
  status: "partial", source: "Alpaca SIP daily", catalogSource: "SEC EDGAR ticker and exchange associations", catalogSourceUrl: "https://www.sec.gov/files/company_tickers_exchange.json", catalogRetrievedAt: "2026-11-28T08:00:00Z",
  adjustmentMethod: "split", currency: "USD", benchmark: "SPY", sampleDate: "2026-11-28", asOf: "2026-11-27", previousSession: "2026-11-25", lastObservedSession: "2026-11-27", ageDays: 1, retrievedAt: "2026-11-28T08:00:10Z", benchmarkReturn: 1.2,
  reason: "Incomplete coverage", coverage: { catalogAssociations: 7655, eligibleAssociations: 7635, sampled: 3, aligned: 2, unavailable: 1, estimatedRotationDays: 1, requestedGroups: 1, referenceGroups: 1, failedGroups: 0 },
  rows: [
    { symbol: "ALFA", cik: "0000000001", name: "Alpha Example", exchange: "NYSE", status: "ok", latestClose: 110, retrievedAt: "2026-11-28T08:00:10Z", returnPercent: 10, relativePercentPoints: 8.8, reason: null },
    { symbol: "BET", cik: "0000000002", name: "Beta Example", exchange: "NYSE", status: "ok", latestClose: 95, retrievedAt: "2026-11-28T08:00:10Z", returnPercent: -5, relativePercentPoints: -6.2, reason: null },
    { symbol: "CHAR", cik: "0000000003", name: "Charlie Example", exchange: "NYSE", status: "unavailable", latestClose: null, retrievedAt: null, returnPercent: null, relativePercentPoints: null, reason: "Missing observations" },
  ],
};
describe("market discovery UI", () => {
  it("shows source, coverage, SPY price comparisons, missing observations, and the full scan limitations", () => {
    const html = renderToStaticMarkup(<MarketDiscovery result={result}/>);
    for (const label of ["7,655", "7,635", "2026-11-27", "2026-11-25", "2026-11-28", "+10.00%", "-5.00%", "+8.80 pp", "Unavailable", "Missing observations", "Alpaca SIP daily", "SEC EDGAR ticker and exchange associations", "not an investment ranking", "Every eligible SEC-listed association", "not verified as common shares", "no dividends", "SPY", "/discover/ALFA"]) expect(html).toContain(label);
  });
  it("paginates the already-scanned rows without dropping any from coverage", () => {
    const rows = Array.from({length: 101}, (_, i) => ({...result.rows[0], symbol: "X"+i}));
    const html = renderToStaticMarkup(<MarketDiscovery result={{...result, rows}} page={2}/>);
    expect(html).toContain("/discover/X100");
    expect(html).not.toContain("/discover/X0");
    expect(html).toContain("101–101 of 101");
  });
  it("clearly shows absent prices and reason rather than mock returns or a zero benchmark", () => {
    const html = renderToStaticMarkup(<MarketDiscovery result={{ ...result, status: "unavailable", reason: "Data not authorized", rows: [], asOf: null, lastObservedSession: null, benchmarkReturn: null, ageDays: null, retrievedAt: null, previousSession: null }}/>) ;
    expect(html).toContain("Data not authorized");
    expect(html).toContain("Unavailable");
    expect(html).not.toContain("+0.00%");
  });
});
