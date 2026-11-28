import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DiscoveryHistoryForm, DiscoveryResults } from "./discovery";
import type { DiscoveryResponse } from "../lib/sec/discovery-catalog";

const result: DiscoveryResponse = {
  status: "ok", source: "SEC EDGAR ticker and exchange associations", sourceUrl: "https://www.sec.gov/files/company_tickers_exchange.json",
  retrievedAt: "2026-11-28T14:00:00Z", query: "NV", matches: 43,
  coverage: { sourceRows: 100, eligibleCount: 70, uniqueIssuers: 60, malformedRows: 1, ambiguousTickers: 2 },
  results: [
    { symbol: "NVDA", name: "NVIDIA Corp", cik: "0001045810", exchange: "Nasdaq", curated: true },
    { symbol: "NVDQ", name: "Other issuer", cik: "0001045811", exchange: "NYSE", curated: false },
  ],
};
describe("discovery UI", () => {
  it("shows source and scope, data rather than financial ranking, with research detail links", () => {
    const html = renderToStaticMarkup(<DiscoveryResults result={result} />);
    expect(html).toContain("43 matches");
    expect(html).toContain("70");
    expect(html).toContain("/discover/NVDA");
    expect(html).toContain("/discover/NVDQ");
    expect(html).toContain("Curated research");
    expect(html).toContain("Discovery only");
    expect(html).toContain("not an investment ranking");
  });
  it("distinguishes unavailable data and no matches", () => {
    expect(renderToStaticMarkup(<DiscoveryResults result={{ status: "unavailable", reason: "Not configured" }} />)).toContain("Not configured");
    expect(renderToStaticMarkup(<DiscoveryResults result={{ ...result, matches: 0, results: [] }} />)).toContain("No eligible associations matched");
  });
  it("shows the authorized bounded CSV form without an automatic market data request", () => {
    const ready = renderToStaticMarkup(<DiscoveryHistoryForm symbol="NVDA" start="2025-11-27" end="2026-11-27" enabled />);
    expect(ready).toContain('action="/api/market/history"');
    expect(ready).toContain('value="NVDA"');
    expect(ready).toContain('max="2026-11-27"');
    expect(ready).toContain("Download historical CSV");
    const disabled = renderToStaticMarkup(<DiscoveryHistoryForm symbol="NVDA" start="2025-11-27" end="2026-11-27" enabled={false} />);
    expect(disabled).toContain("disabled");
    expect(disabled).toContain("Historical IEX export is not configured");
  });
});
