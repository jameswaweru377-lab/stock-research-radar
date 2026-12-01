import { describe, expect, it, vi } from "vitest";
import { getAlpacaFeedHealth } from "./alpaca-feed-health.server";

const env = { ALPACA_API_KEY: "test-key", ALPACA_API_SECRET: "test-secret", ALPACA_CORPORATE_ACTIONS_ENABLED: "true" };
const now = new Date("2026-12-01T15:00:00.000Z");
const ok = (stamp = "2026-12-01T14:59:00.000Z") => new Response(JSON.stringify({
  bars: { AAPL: { t: stamp, o: 100, h: 101, l: 99, c: 100.5, v: 12345 } },
}), { status: 200, headers: { "Content-Type": "application/json" } });
const corporateOk = () => {
  const body = JSON.stringify({ corporate_actions: { forward_splits: [], reverse_splits: [] }, next_page_token: null });
  return new Response(body, { status: 200, headers: { "Content-Type": "application/json", "Content-Length": String(new TextEncoder().encode(body).length) } });
};

describe("Alpaca feed entitlement diagnostic", () => {
  it("reports IEX and SIP availability without returning credentials", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => String(input).includes("/v1/corporate-actions") ? corporateOk() : ok());
    const result = await getAlpacaFeedHealth({ env, fetcher, clock: () => now });
    expect(result.status).toBe("ready");
    expect(result.iex).toMatchObject({ status: "available", latestBarAt: "2026-12-01T14:59:00.000Z", ageSeconds: 60 });
    expect(result.sip.status).toBe("available");
    expect(result.corporateActions.status).toBe("available");
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(String(fetcher.mock.calls[0][0])).toContain("feed=iex");
    expect(String(fetcher.mock.calls[1][0])).toContain("feed=sip");
    expect(String(fetcher.mock.calls[2][0])).toContain("/v1/corporate-actions");
    expect(JSON.stringify(result)).not.toContain("test-secret");
  });

  it("reports Basic-plan SIP restriction without failing IEX", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) =>
      String(input).includes("feed=sip") ? new Response("forbidden", { status: 403 }) :
        String(input).includes("/v1/corporate-actions") ? corporateOk() : ok());
    const result = await getAlpacaFeedHealth({ env, fetcher, clock: () => now });
    expect(result.iex.status).toBe("available");
    expect(result.sip.status).toBe("not-entitled");
    expect(result.corporateActions.status).toBe("available");
  });

  it("returns not configured without making provider requests", async () => {
    const fetcher = vi.fn();
    const result = await getAlpacaFeedHealth({ env: {}, fetcher, clock: () => now });
    expect(result.status).toBe("not-configured");
    expect(result.iex.status).toBe("not-configured");
    expect(result.corporateActions.status).toBe("not-configured");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("rejects malformed or future provider timestamps", async () => {
    const malformed = vi.fn(async () => new Response(JSON.stringify({ bars: { AAPL: { t: "not-a-date" } } }), { status: 200 }));
    const result = await getAlpacaFeedHealth({ env, fetcher: malformed, clock: () => now });
    expect(result.iex.status).toBe("unavailable");
  });

  it("distinguishes unauthorized credentials and rate limiting", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) =>
      String(input).includes("feed=sip") ? new Response("", { status: 429 }) : new Response("", { status: 401 }));
    const result = await getAlpacaFeedHealth({ env, fetcher, clock: () => now });
    expect(result.iex.status).toBe("unauthorized");
    expect(result.sip.status).toBe("rate-limited");
  });
});
