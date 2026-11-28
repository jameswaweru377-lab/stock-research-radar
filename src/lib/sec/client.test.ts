import { describe, expect, it, vi } from "vitest";
import { assertSecUserAgent, createSecClient } from "./client";

const identity = "Stock Research Radar/1.0 radar@research-lab.edu";

describe("SEC outbound safeguards", () => {
  it.each(["example.com", "example.org", "example.net", "sub.example.org", "foo.invalid", "foo.test", "foo.example", "foo.localhost"])("rejects reserved contact %s", domain => {
    expect(() => assertSecUserAgent("Stock Research Radar radar@" + domain)).toThrow("monitored contact");
  });
  it("shares request-start spacing across separate clients", async () => {
    const starts: number[] = [];
    const fetcher = vi.fn(async () => { starts.push(Date.now()); return Response.json({}); });
    await Promise.all([createSecClient(identity, fetcher).getTickers(), createSecClient(identity, fetcher).getCompanyFacts("0000320193"), createSecClient(identity, fetcher).getSubmissions("0000320193")]);
    expect(starts).toHaveLength(3);
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(235);
    expect(starts[2] - starts[1]).toBeGreaterThanOrEqual(235);
  });
  it("retries transient 503 and 429 with bounded backoff", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(new Response("", { status: 429, headers: { "Retry-After": "1" } })).mockResolvedValueOnce(Response.json({}));
    await createSecClient(identity, fetcher).getTickers();
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it("does not retry a permanent 404 or long Retry-After", async () => {
    const permanent = vi.fn(async () => new Response("", { status: 404 }));
    await expect(createSecClient(identity, permanent).getTickers()).rejects.toThrow("404");
    expect(permanent).toHaveBeenCalledTimes(1);
    const limited = vi.fn(async () => new Response("", { status: 429, headers: { "Retry-After": "120" } }));
    await expect(createSecClient(identity, limited).getTickers()).rejects.toThrow("429");
    expect(limited).toHaveBeenCalledTimes(1);
  });
});
