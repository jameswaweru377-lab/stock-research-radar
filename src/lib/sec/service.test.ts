import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  tickers: vi.fn(), facts: vi.fn(), submissions: vi.fn(),
}));
vi.mock("./client", () => ({
  isSecUserAgentConfigured: () => true,
  createSecClient: () => ({ getTickers: mocks.tickers, getCompanyFacts: mocks.facts, getSubmissions: mocks.submissions }),
}));
import { getSecResearch, getSecResearchByAssociation } from "./service";

describe("SEC research event integration", () => {
  beforeEach(() => {
    vi.stubEnv("SEC_USER_AGENT", "Test Research Contact");
    vi.resetAllMocks();
    mocks.tickers.mockResolvedValue({ "0": { cik_str: 320193, ticker: "TEST", title: "Synthetic issuer" } });
    mocks.facts.mockResolvedValue({ cik: 320193, entityName: "Synthetic issuer", facts: {} });
    mocks.submissions.mockResolvedValue({ cik: "0000320193", name: "Synthetic issuer", filings: { recent: { form: [], accessionNumber: [], filingDate: [], items: [] } } });
  });
  afterEach(() => vi.unstubAllEnvs());
  it("attaches official and share evidence using just the existing three provider calls", async () => {
    const result = await getSecResearch("TEST");
    expect(result.status).toBe("ok");
    if (result.status !== "ok") throw new Error("Unavailable");
    expect(result.events?.status).toBe("ok");
    expect(result.ownership?.status).toBe("unavailable");
    expect(result.disclosures).toMatchObject({cik: result.cik, checkedAt: result.retrievedAt, records: []});
    expect(result.accountingQuality?.status).toBe("unavailable");
    expect(result.accountingQuality?.retrievedAt).toBe(result.retrievedAt);
    expect(mocks.tickers).toHaveBeenCalledOnce();
    expect(mocks.facts).toHaveBeenCalledOnce();
    expect(mocks.submissions).toHaveBeenCalledOnce();
  });
  it("uses the verified catalog CIK directly and checks the listing identity", async () => {
    mocks.submissions.mockResolvedValue({cik:"0000320193",name:"Synthetic issuer",entityType:"operating",sic:"3674",sicDescription:"Semiconductors",tickers:["TEST"],exchanges:["Nasdaq"],filings:{recent:{form:[],accessionNumber:[],filingDate:[],items:[]}}});
    const row={symbol:"TEST",name:"Synthetic issuer",cik:"0000320193",exchange:"Nasdaq"};
    expect(await getSecResearchByAssociation(row)).toMatchObject({status:"ok",cik:row.cik,symbol:row.symbol});
    expect(mocks.tickers).not.toHaveBeenCalled();
    expect(await getSecResearchByAssociation(row)).not.toHaveProperty("lifecycleHistory");
    expect(await getSecResearchByAssociation(row,false,true)).toHaveProperty("lifecycleHistory");
    expect(await getSecResearchByAssociation({...row,exchange:"NYSE"})).toMatchObject({status:"error"});
  });
  it("rejects a wrong-issuer response rather than misattributing events", async () => {
    mocks.submissions.mockResolvedValue({ cik: 1, filings: {} });
    expect(await getSecResearch("TEST")).toMatchObject({ status: "error", reason: expect.stringContaining("issuer") });
  });
});
