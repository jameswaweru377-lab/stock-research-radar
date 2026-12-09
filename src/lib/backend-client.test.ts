import { describe, expect, it, vi } from "vitest";
import { getBackendHealth, resolveBackendHealthEndpoint } from "./backend-client";

const origin = "https://radar-python.up.railway.app";
const validHealth = { status: "ok", mode: "research-only", liveExecution: false,
  backtestEnabled: false, storage: "none", marketFeed: "not connected" };

describe("private research backend health probe", () => {
  it("accepts only the fixed Railway https origin and health path", () => {
    expect(resolveBackendHealthEndpoint(origin)?.href).toBe(`${origin}/health`);
    expect(resolveBackendHealthEndpoint(`${origin}/`)?.href).toBe(`${origin}/health`);
    for (const input of [undefined, "", "http://radar-python.up.railway.app", "https://localhost", "https://127.0.0.1",
      "https://169.254.169.254", "https://radar-python.up.railway.app.evil.net", `${origin}:443`, `${origin}/private`,
      `${origin}/?q=x`, `${origin}#fragment`, "https://secret@radar-python.up.railway.app", " https://radar-python.up.railway.app",
      `${origin}\n`, "https://radar%2Dpython.up.railway.app", "https://-radar.up.railway.app", "https://radar-.up.railway.app"]) {
      expect(resolveBackendHealthEndpoint(input)).toBeNull();
    }
  });

  it("does not fetch when a valid origin is not configured", async () => {
    const request = vi.fn<typeof fetch>();
    expect(await getBackendHealth("https://example.com", request)).toMatchObject({status: "not_configured", liveExecution: false});
    expect(request).not.toHaveBeenCalled();
  });

  it("probes without auth or redirects, and returns only the permitted response fields", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ...validHealth,
      backtestEnabled: true, privateToken: "must-not-leak", url: origin }));
    const health = await getBackendHealth(origin, request);
    expect(health).toMatchObject({status: "available", liveExecution: false, backtestEnabled: true});
    expect(JSON.stringify(health)).not.toContain("must-not-leak");
    expect(JSON.stringify(health)).not.toContain(origin);
    expect(request).toHaveBeenCalledOnce();
    const [url, init] = request.mock.calls[0];
    expect(String(url)).toBe(`${origin}/health`);
    expect(init).toMatchObject({method: "GET", redirect: "manual", credentials: "omit", cache: "no-store", headers: {Accept: "application/json"}});
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("rejects any unsafe live-execution state and malformed data", async () => {
    for (const report of [{...validHealth, liveExecution: true}, {...validHealth, backtestEnabled: "true"}, {...validHealth, storage: "database"}, {status: "ok"}, []]) {
      const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(report));
      expect(await getBackendHealth(origin, request)).toMatchObject({status: "unavailable", backtestEnabled: false, liveExecution: false});
    }
  });

  it("fails closed on errors, non-JSON and oversized body without disclosing exception details", async () => {
    const error = vi.fn<typeof fetch>().mockRejectedValue(new Error("secret path and origin"));
    expect(JSON.stringify(await getBackendHealth(origin, error))).not.toContain("secret path");
    const responses = [new Response("oops", {status: 500}), new Response("not JSON"), new Response("bad", {headers:{"Content-Type":"application/json"}}),
      new Response("x".repeat(4097), {headers:{"Content-Type":"application/json"}}),
      new Response("{}", {headers:{"Content-Type":"application/json", "Content-Length":"999999"}})];
    for (const response of responses) {
      const request = vi.fn<typeof fetch>().mockResolvedValue(response);
      expect(await getBackendHealth(origin, request)).toMatchObject({status: "unavailable", backtestEnabled: false});
    }
  });
});
