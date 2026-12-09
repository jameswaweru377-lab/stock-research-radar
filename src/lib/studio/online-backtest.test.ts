import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { HistoryQuery, HistoryRow } from "../history-feed";
import { createOnlineBacktestHandlers, prepareHistoricalResearch, researchHistoryRange } from "./online-backtest";

const now = new Date("2026-11-28T12:30:00Z");
const owner = "12345678-1234-1234-1234-123456789abc";
const origin = "https://radar-python.up.railway.app";
const env = {
  NODE_ENV: "production",
  RADAR_ONLINE_BACKTEST_ENABLED: "true",
  RADAR_RESEARCH_OWNER_ID: owner,
  RADAR_BACKEND_ORIGIN: origin,
  RADAR_RESEARCH_API_TOKEN: "server-only-auth-token-abcdefghijklmnopqrstuvwxyz",
  ALPACA_HISTORY_ENABLED: "true",
  ALPACA_API_KEY: "private-market-key",
  ALPACA_API_SECRET: "private-market-secret",
  RADAR_CLOUD_SYNC_ENABLED: "true",
  SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abcdefghijklmnopqrst",
};
const account = { id: owner, email: "fixture@example.org", role: "authenticated", is_anonymous: false,
  email_confirmed_at: "2026-01-01T00:00:00Z", factors: [] };
const route = "https://radar.example.org/api/account/research/evaluate";
const baseHeaders = {
  "Origin": "https://radar.example.org", "Sec-Fetch-Site": "same-origin",
  "Cookie": "__Secure-radar-account=aaa.bbb.ccc",
  "Content-Type": "application/json",
};
const input = { symbol: "ANF", authorized: true, confirm_research_only: true };
const post = (changes: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  new Request(route, { method: "POST", headers: { ...baseHeaders, ...headers }, body: JSON.stringify({ ...input, ...changes }) });
const get = (headers = baseHeaders) => new Request(route, { headers });

function testRows(query: HistoryQuery): HistoryRow[] {
  const rows: HistoryRow[] = [];
  for (let day = new Date(query.start + "T00:00:00Z"); day.toISOString().slice(0, 10) <= query.end; day = new Date(day.getTime()+86400000)) {
    if ([0, 6].includes(day.getUTCDay())) continue;
    rows.push({ symbol: query.symbol, date: day.toISOString().slice(0, 10), open: 20, high: 22, low: 19, close: 21, volume: 500_000 });
  }
  return rows;
}

function remoteReport(payload: Record<string, unknown>) {
  const csv = String(payload.csv_text);
  const asset = testRows({ symbol: "ANF", start: "2023-11-28", end: "2026-11-27" });
  const m = { initial_equity: "10000", ending_equity: "10100", total_return: "0.01", cagr: "0.02", annualized_volatility: "0.01", sharpe: null, max_drawdown: "0.005" };
  const starts = Array.from({length: Math.floor((asset.length-252)/63)}, (_,i)=>252+i*63);
  return { mode: "research-only", liveExecution: false, report: {
    schema_version: 1, report_type: "historical_walk_forward", status: "historical_import_unverified",
    asset: "ANF", benchmark: "SPY", research_qualified: false, mechanical_pass: false, live_execution: false,
    provenance: { source: payload.source, retrieved_at: "2026-11-28T12:30:00+00:00",
      adjustment_method: "split_adjusted_ohlcv", currency: "USD",
      sha256: createHash("sha256").update(csv).digest("hex"), first_session: asset[0].date,
      as_of: asset.at(-1)?.date, session_count: asset.length, user_attested_authorized: true },
    universe: { status: "absent", complete_universe_verified: false },
    strategy: m, benchmark_metrics: m,
    folds: starts.map((start,i)=>({ train_start: asset[start-252].date, train_end: asset[start-1].date, test_start: asset[start].date, test_end: asset[start+62].date,
      train_sessions: 252, test_sessions: 63, selected: [10,50], test_return: "0.01", test_fills: i===0?1:0 })),
    equity_curve: asset.slice(252,252+starts.length*63).map(row=>({date:row.date,equity:"10100",benchmark_equity:"10100"})),
    fills: [{ signal_date: asset[251].date, execution_date: asset[252].date, side: "BUY" }],
    rejection_reasons: ["Insufficient fills"], limitations: ["Unverified exchange-session completeness"], turnover: "0.1", commissions: "1", spread_cost: "1", slippage_cost: "1", halted_on: null,
  } };
}

function setup(overrides: Record<string,string | undefined> = {}, reportOverride?: (output: ReturnType<typeof remoteReport>)=>unknown, user: unknown = account) {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
    if (String(url) === env.SUPABASE_URL + "/auth/v1/user") return Response.json(user);
    if (String(url) === origin + "/v1/research/walk-forward") {
      const payload = JSON.parse(String(init?.body));
      const output = remoteReport(payload);
      return Response.json(reportOverride ? reportOverride(output) : output);
    }
    throw new Error("Unexpected network destination.");
  });
  const history = vi.fn(async (query: HistoryQuery) => testRows(query));
  const handlers = createOnlineBacktestHandlers({ env: { ...env, ...overrides }, fetcher, history, now: () => now });
  return { handlers, history, fetcher };
}

describe("bounded historical evidence", () => {
  it("uses an approximately three-year window ending on the prior New York calendar day", () => {
    expect(researchHistoryRange(now)).toEqual({ start: "2023-11-28", end: "2026-11-27" });
    // At 01:00 UTC, New York is still on the previous date.
    expect(researchHistoryRange(new Date("2026-11-28T01:00:00Z")).end).toBe("2026-11-26");
  });
  it("retains exact paired price/volume observations and no synthetic or membership claims", () => {
    const range = { start: "2023-11-28", end: "2026-11-27" };
    const asset = testRows({ symbol: "ANF", ...range });
    const benchmark = testRows({ symbol: "SPY", ...range });
    const payload = prepareHistoricalResearch("ANF", asset, benchmark, range, now);
    expect(payload).toMatchObject({ asset: "ANF", benchmark: "SPY", kind: "historical", adjustment_method: "split_adjusted_ohlcv", authorized: true, confirm_research_only: true, retrieved_at: now.toISOString() });
    expect(payload.csv_text).toContain("2023-11-28,20,22,19,21,500000,ANF");
    expect(payload.csv_text).toContain("2026-11-27,20,22,19,21,500000,SPY");
    expect(payload.csv_text.trim().split("\n")).toHaveLength(asset.length * 2 + 1);
    expect(payload).not.toHaveProperty("membership_text");
  });
  it("rejects missing dates, stale or short windows, inconsistent prices, and invalid volume without imputation", () => {
    const range = { start: "2023-11-28", end: "2026-11-27" };
    const asset = testRows({ symbol: "ANF", ...range });
    const benchmark = testRows({ symbol: "SPY", ...range });
    expect(() => prepareHistoricalResearch("ANF", asset.filter((_, i) => i !== 200), benchmark, range, now)).toThrow();
    expect(() => prepareHistoricalResearch("ANF", asset.slice(100), benchmark.slice(100), range, now)).toThrow();
    expect(() => prepareHistoricalResearch("ANF", asset.slice(0,-10), benchmark.slice(0,-10), range, now)).toThrow();
    expect(() => prepareHistoricalResearch("ANF", asset.map((r,i)=>i===1?{...r,volume:0}:r), benchmark, range, now)).toThrow();
    expect(() => prepareHistoricalResearch("ANF", asset.map((r,i)=>i===1?{...r,high:20}:r), benchmark, range, now)).toThrow();
    expect(() => prepareHistoricalResearch("ANF", asset.filter((_,i)=>i<100||i>110), benchmark.filter((_,i)=>i<100||i>110), range, now)).toThrow();
  });
});

describe("authenticated online historical research", () => {
  it.each([{ RADAR_ONLINE_BACKTEST_ENABLED: "false" }, { RADAR_RESEARCH_OWNER_ID: "" },
    { RADAR_RESEARCH_API_TOKEN: "short" }, { RADAR_BACKEND_ORIGIN: "https://evil.example.org/" },
    { RADAR_BACKEND_ORIGIN: origin + "/other" }, { ALPACA_HISTORY_ENABLED: "false" }, { RADAR_CLOUD_SYNC_ENABLED: "false" }])("fails closed if security/data/owner configuration is missing %j", async change => {
    const { handlers, fetcher, history } = setup(change);
    expect((await handlers.GET(get())).status).toBe(503);
    expect((await handlers.POST(post())).status).toBe(503);
    expect(history).not.toHaveBeenCalled(); expect(fetcher).not.toHaveBeenCalled();
  });
  it("requires same-origin POST, valid session, verified allowed owner and explicit consent before costly calls", async () => {
    const { handlers, fetcher, history } = setup();
    expect((await handlers.POST(post({}, { "Origin": "https://other.example.org" }))).status).toBe(403);
    expect((await handlers.POST(post({}, { "Cookie": "" }))).status).toBe(401);
    expect((await handlers.POST(post({ confirm_research_only: false }))).status).toBe(400);
    expect((await handlers.POST(post({ authorized: false }))).status).toBe(400);
    expect((await handlers.POST(post({ symbol: "SPY" }))).status).toBe(400);
    expect((await handlers.POST(post({ benchmark: "OTHER" }))).status).toBe(400);
    expect((await handlers.POST(post({ csv_text: "arbitrary" }))).status).toBe(400);
    expect((await handlers.POST(post({}, { "Sec-Fetch-Site": "cross-site" }))).status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled(); expect(history).not.toHaveBeenCalled();
    for (const invalid of [{...account,id:"00000000-0000-0000-0000-000000000000"}, {...account,email_confirmed_at:null}, {...account,is_anonymous:true}, {...account,factors:[{status:"verified"}]}]) {
      const blocked = setup({}, undefined, invalid);
      expect((await blocked.handlers.POST(post())).status).toBe(403);
      expect(blocked.history).not.toHaveBeenCalled();
      expect(blocked.fetcher).toHaveBeenCalledTimes(1);
    }
  });
  it("checks readiness for the verified owner without loading market data or pinging Railway", async () => {
    const { handlers, fetcher, history } = setup();
    const response = await handlers.GET(get());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ready", liveExecution: false });
    expect(fetcher).toHaveBeenCalledTimes(1); expect(history).not.toHaveBeenCalled();
  });
  it("only requests the selected symbol and SPY, forwards bounded actual data with server auth, verifies output and rate limits repeats", async () => {
    const { handlers, fetcher, history } = setup();
    const response = await handlers.POST(post());
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result).toMatchObject({ status: "ok", liveExecution: false, report: { status: "historical_import_unverified", asset: "ANF", benchmarkSymbol: "SPY", costs: 3, mechanicalPass: false } });
    expect(JSON.stringify(result)).not.toContain(env.RADAR_RESEARCH_API_TOKEN);
    expect(history.mock.calls.map(([query]) => query)).toEqual([
      {symbol:"ANF",start:"2023-11-28",end:"2026-11-27"}, {symbol:"SPY",start:"2023-11-28",end:"2026-11-27"},
    ]);
    const [url, init] = fetcher.mock.calls[1];
    expect(String(url)).toBe(origin + "/v1/research/walk-forward");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer " + env.RADAR_RESEARCH_API_TOKEN);
    expect(init).toMatchObject({redirect: "manual",credentials:"omit",cache:"no-store"});
    expect(String(init?.body)).not.toContain(env.RADAR_RESEARCH_API_TOKEN);
    expect((await handlers.POST(post())).status).toBe(429);
    expect(history).toHaveBeenCalledTimes(2);
  });
  it.each([
    (x: ReturnType<typeof remoteReport>)=>({...x,liveExecution:true}),
    (x: ReturnType<typeof remoteReport>)=>({...x,report:{...x.report,asset:"WRONG"}}),
    (x: ReturnType<typeof remoteReport>)=>({...x,report:{...x.report,provenance:{...x.report.provenance,sha256:"a".repeat(64)}}}),
    (x: ReturnType<typeof remoteReport>)=>({...x,report:{...x.report,status:"synthetic"}}),
    (x: ReturnType<typeof remoteReport>)=>({...x,report:{...x.report,folds:x.report.folds.slice(1)}}),
    (x: ReturnType<typeof remoteReport>)=>({...x,report:{...x.report,equity_curve:x.report.equity_curve.slice(1)}}),
  ])("rejects incompatible backend output without returning a report", async change => {
    const { handlers } = setup({},change);
    const r = await handlers.POST(post());
    expect(r.status).toBe(502);
    expect(await r.json()).not.toHaveProperty("report");
  });
  it("returns a safe unavailable status without backend calls for incomplete market evidence", async () => {
    const { handlers, fetcher, history } = setup();
    history.mockImplementation(async query=>query.symbol==="ANF"?testRows(query).slice(0,-1):testRows(query));
    const response = await handlers.POST(post());
    expect(response.status).toBe(422);
    expect(await response.json()).not.toHaveProperty("report");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("rejects oversized or invalid body before verification/provider calls", async () => {
    const { handlers, fetcher, history } = setup();
    expect((await handlers.POST(new Request(route,{method:"POST",headers:baseHeaders,body:"x".repeat(4097)}))).status).toBe(413);
    expect((await handlers.POST(post({},{"Content-Type":"text/plain"}))).status).toBe(415);
    expect(fetcher).not.toHaveBeenCalled(); expect(history).not.toHaveBeenCalled();
  });
});
