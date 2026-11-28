import { afterEach, describe, expect, it, vi } from "vitest";
import { listSecCompanies } from "./service";

const identity = "Stock Research Radar/1.0 radar@research-lab.edu";

const samplePayload = {
  0: { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." },
  1: { cik_str: 789019, ticker: "MSFT", title: "Microsoft Corporation" },
  2: { cik_str: 1018724, ticker: "AMZN", title: "Amazon.com Inc." },
};

afterEach(() => {
  delete process.env.SEC_USER_AGENT;
});

describe("listSecCompanies", () => {
  it("reports unavailable when no SEC contact is configured", async () => {
    delete process.env.SEC_USER_AGENT;
    const result = await listSecCompanies();
    expect(result.status).toBe("unavailable");
    expect(result.companies).toEqual([]);
  });

  it("returns the full company list when the query is empty", async () => {
    process.env.SEC_USER_AGENT = identity;
    const fetcher = vi.fn(async () => Response.json(samplePayload));
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetcher as unknown as typeof fetch;
    try {
      const result = await listSecCompanies();
      expect(result.status).toBe("ok");
      if (result.status === "ok") {
        expect(result.total).toBe(3);
        expect(result.companies.map(company => company.symbol).sort()).toEqual(["AAPL", "AMZN", "MSFT"]);
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("filters by symbol or name substring, case-insensitively", async () => {
    process.env.SEC_USER_AGENT = identity;
    const fetcher = vi.fn(async () => Response.json(samplePayload));
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetcher as unknown as typeof fetch;
    try {
      const bySymbol = await listSecCompanies("msft");
      const byName = await listSecCompanies("apple");
      expect(bySymbol.status).toBe("ok");
      expect(byName.status).toBe("ok");
      if (bySymbol.status === "ok") expect(bySymbol.companies.map(c => c.symbol)).toEqual(["MSFT"]);
      if (byName.status === "ok") expect(byName.companies.map(c => c.symbol)).toEqual(["AAPL"]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("reports an error without inventing results when the SEC request fails", async () => {
    process.env.SEC_USER_AGENT = identity;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    try {
      const result = await listSecCompanies();
      expect(result.status).toBe("error");
      expect(result.companies).toEqual([]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
