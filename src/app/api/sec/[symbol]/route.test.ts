import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readListingSymbols: vi.fn(),
  getSecResearch: vi.fn(),
  getSecResearchByAssociation: vi.fn(),
}));
vi.mock("../../../../lib/market/listing-snapshot.server", () => ({ readListingSymbols: mocks.readListingSymbols }));
vi.mock("../../../../lib/sec/service", () => ({ getSecResearch: mocks.getSecResearch, getSecResearchByAssociation: mocks.getSecResearchByAssociation }));

import { GET } from "./route";

const ok = { status: "ok", source: "SEC EDGAR Company Facts and Submissions", symbol: "NVDA", company: "NVIDIA", cik: "0001045810", retrievedAt: "2026-12-17T00:00:00Z", facts: [], history: {}, ratios: [], filings: [] };
const call = (url: string, symbol = "NVDA") => GET(new Request(url), { params: Promise.resolve({ symbol }) });

describe("SEC research route", () => {
  beforeEach(() => vi.resetAllMocks());
  it("uses the snapshot's SEC association for a stock page when it has one", async () => {
    mocks.readListingSymbols.mockResolvedValue({ rows: [{ symbol: "NVDA", cik: "0001045810", name: "NVIDIA", exchange: "Nasdaq" }] });
    mocks.getSecResearchByAssociation.mockResolvedValue(ok);
    const response = await call("https://radar.test/api/sec/NVDA?overview=1");
    expect(response.status).toBe(200);
    expect(mocks.getSecResearchByAssociation).toHaveBeenCalledWith({ cik: "0001045810", symbol: "NVDA", name: "NVIDIA", exchange: "Nasdaq" }, false, true);
    expect(mocks.getSecResearch).not.toHaveBeenCalled();
  });
  it("falls back to SEC's ticker file when the snapshot has no association, so key stats still show", async () => {
    mocks.readListingSymbols.mockResolvedValue({ rows: [{ symbol: "NVDA", name: "NVIDIA", exchange: "Nasdaq" }] });
    mocks.getSecResearch.mockResolvedValue(ok);
    const response = await call("https://radar.test/api/sec/nvda?overview=1", "nvda");
    expect(response.status).toBe(200);
    expect(mocks.getSecResearch).toHaveBeenCalledWith("NVDA");
  });
  it("still reports a failed SEC source as an error", async () => {
    mocks.getSecResearch.mockResolvedValue({ status: "error", reason: "SEC data request failed." });
    const response = await call("https://radar.test/api/sec/NVDA");
    expect(response.status).toBe(502);
    expect(mocks.readListingSymbols).not.toHaveBeenCalled();
  });
});
