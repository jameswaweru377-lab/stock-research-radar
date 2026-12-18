import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const post = (body: unknown, origin = "http://x.test") => new Request("http://x.test/api/research/runs", { method: "POST", headers: { "Content-Type": "application/json", origin }, body: JSON.stringify(body) });
const runs = (status: string, conclusion: string | null, updated = "2020-01-01T00:00:00Z") => Response.json({ workflow_runs: [{ status, conclusion, updated_at: updated }] });
beforeEach(() => { process.env.RESEARCH_DISPATCH_TOKEN = "t"; });
afterEach(() => { vi.unstubAllGlobals(); delete process.env.RESEARCH_DISPATCH_TOKEN; });

it("rejects unknown tests, other origins and a missing token", async () => {
  expect((await POST(post({ name: "nope" }))).status).toBe(400);
  expect((await POST(post({ name: "Small-stock jumps" }, "http://evil.test"))).status).toBe(403);
  delete process.env.RESEARCH_DISPATCH_TOKEN;
  expect((await POST(post({ name: "Small-stock jumps" }))).status).toBe(503);
});

it("refuses while another test is running, and names it", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("research-ranked-v3.yml") ? runs("in_progress", null) : runs("completed", "success")));
  const r = await POST(post({ name: "Small-stock jumps" }));
  expect(r.status).toBe(409);
  expect((await r.json()).error).toMatch(/Ranked list vs SPY, after costs/);
});

it("starts the run when idle and allowed", async () => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { calls.push((init?.method ?? "GET") + " " + url); return init?.method === "POST" ? new Response(null, { status: 204 }) : runs("completed", "success"); }));
  const r = await POST(post({ name: "Small-stock jumps" }));
  expect(r.status).toBe(200);
  expect(calls.at(-1)).toMatch(/POST .*research-small-spikes\.yml\/dispatches/);
});

it("blocks a repeat run in the same period and queued tests", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => runs("completed", "success", new Date().toISOString())));
  expect((await POST(post({ name: "Small-stock jumps" }))).status).toBe(403);
  expect((await POST(post({ name: "New 52-week highs" }))).status).toBe(403);  // ran this week already
});
