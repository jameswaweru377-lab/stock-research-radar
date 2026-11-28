import { afterEach, describe, expect, it, vi } from "vitest";
import { secProvider } from "./sec-provider";

const identity = "Stock Research Radar/1.0 radar@research-lab.edu";

const samplePayload = {
  0: { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." },
  1: { cik_str: 789019, ticker: "MSFT", title: "Microsoft Corporation" },
  2: { cik_str: 1018724, ticker: "AMZN", title: "Amazon.com Inc." },
};

function withSecFetch<T>(payload: unknown, run: () => Promise<T>): Promise<T> {
  process.env.SEC_USER_AGENT = identity;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = vi.fn(async () => Response.json(payload)) as unknown as typeof fetch;
  return run().finally(() => {
    globalThis.fetch = originalFetch;
  });
}

afterEach(() => {
  delete process.env.SEC_USER_AGENT;
});

describe("secProvider", () => {
  it("is unavailable without a configured SEC contact, never inventing a universe", async () => {
    delete process.env.SEC_USER_AGENT;
    const result = await secProvider.listStocks();
    expect(result.status).toBe("unavailable");
    expect(result.data).toBeNull();
  });

  it("lists a bounded sample drawn from the full SEC file, not a hand-picked list", async () => {
    await withSecFetch(samplePayload, async () => {
      const result = await secProvider.listStocks();
      expect(result.status).toBe("ok");
      expect(result.coverage).toBe(3);
      expect(result.data).toHaveLength(3);
      for (const row of result.data ?? []) {
        expect(row.price.status).toBe("unavailable");
        expect(row.return1y.status).toBe("unavailable");
      }
    });
  });

  it("resolves any ticker present in the SEC file, not only a bundled shortlist", async () => {
    await withSecFetch(samplePayload, async () => {
      const result = await secProvider.getStock("msft");
      expect(result.status).toBe("ok");
      expect(result.data?.symbol).toBe("MSFT");
      expect(result.data?.name).toBe("Microsoft Corporation");
    });
  });

  it("reports unavailable for a ticker the SEC file does not contain", async () => {
    await withSecFetch(samplePayload, async () => {
      const result = await secProvider.getStock("ZZZZZ");
      expect(result.status).toBe("unavailable");
      expect(result.data).toBeNull();
    });
  });

  it("rejects malformed symbol input without a network request", async () => {
    process.env.SEC_USER_AGENT = identity;
    const fetcher = vi.fn();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetcher as unknown as typeof fetch;
    try {
      const result = await secProvider.getStock("<img src=x>");
      expect(result.status).toBe("unavailable");
      expect(fetcher).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
