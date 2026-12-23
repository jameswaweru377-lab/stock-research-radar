import { afterEach, describe, expect, it, vi } from "vitest";
import { applyCloudImport, localBoardKey, localWatchlistKey, parseCloudSnapshot, planWorkspaceImport, readLocalWorkspace } from "./cloud-sync";
import { researchSymbols } from "./data/seed";
import { GET, POST } from "../app/api/account/route";

const symbol = researchSymbols[0];
const another = researchSymbols[1];
const note = { symbol, stage: "investigating" as const, note: "Private research" };
const cloudNote = { symbol, stage: "shortlist" as const, note: "Cloud research" };
const empty = { symbols: [], notes: [] };
function storage(initial: Iterable<[string, string]> = []) {
  const values = new Map(initial);
  return { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v); }, values };
}
describe("opt-in account workspace data", () => {
  it("does not upload default demo records or inspect unrelated storage", () => {
    const data = storage([["radar.paper.v1", "private not included"]]);
    const read = vi.spyOn(data, "getItem");
    expect(readLocalWorkspace(data)).toEqual(empty);
    expect(read.mock.calls).toEqual([[localWatchlistKey], [localBoardKey]]);
  });
  it("copies explicit saved records, not empty default cards", () => {
    const data = storage([[localWatchlistKey, JSON.stringify([symbol])], [localBoardKey, JSON.stringify({ version: 1, cards: [note, { symbol: another, stage: "inbox", note: "" }] })]]);
    expect(readLocalWorkspace(data)).toEqual({ symbols: [symbol], notes: [note] });
  });
  it.each([null, { symbols: ["AAPL", "AAPL"], notes: [] }, { symbols: [], notes: [{ ...note, user_id: "forged" }] },
    { symbols: ["AAPL?x"], notes: [] }, { symbols: [], notes: [{ ...note, stage: "buy" }] },
    { ...empty, paper: "not allowed" }, { symbols: [], notes: [{ ...note, note: "x".repeat(2001) }] }])("rejects malformed or extra payload fields", value => {
      expect(() => parseCloudSnapshot(value)).toThrow();
    });
  it("does not lose destination data or overwrite local research conflicts", () => {
    const dest = { symbols: [symbol], notes: [note] };
    const src = { symbols: [another], notes: [cloudNote, { symbol: another, stage: "shortlist" as const, note: "New" }] };
    const plan = planWorkspaceImport(dest, src, true);
    expect(plan.combined.symbols).toEqual([symbol, another]);
    expect(plan.combined.notes[0]).toEqual(note);
    expect(plan.conflicts).toEqual([symbol]);
    expect(plan.addedNotes).toHaveLength(1);
  });
  it("stops instead of overwriting damaged local data", () => {
    const data = storage([[localWatchlistKey, "malformed"]]);
    expect(() => applyCloudImport(data, { symbols: [symbol], notes: [note] })).toThrow();
    expect(data.values.get(localWatchlistKey)).toBe("malformed");
    expect(data.values.has(localBoardKey)).toBe(false);
  });
  it("writes only confirmed additions to the two workspace keys", () => {
    const data = storage([["private", "unchanged"]]);
    expect(applyCloudImport(data, { symbols: [symbol], notes: [note] })).toMatchObject({ savedSymbols: 1, savedNotes: 1, failed: [] });
    expect(readLocalWorkspace(data)).toEqual({ symbols: [symbol], notes: [note] });
    expect(data.values.get("private")).toBe("unchanged");
  });
});

const base = "https://radar.example";
const providerHost = "https://abcdefghijklmnopqrst.supabase.co";
const userId = "00000000-0000-4000-8000-000000000001";
const differentId = "00000000-0000-4000-8000-000000000002";
const token = "aaa.bbb.ccc";
const cookie = "radar-account=" + token;
function configure() {
  vi.stubEnv("RADAR_CLOUD_SYNC_ENABLED", "true");
  vi.stubEnv("SUPABASE_URL", providerHost);
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_" + "testing-key".repeat(3));
}
const verified = { id: userId, role: "authenticated", email: "fixture@example.invalid",
  is_anonymous: false, email_confirmed_at: "2025-01-01T00:00:00Z", factors: [] };
const json = (value: unknown, status = 200, headers: HeadersInit = {}) => Response.json(value, { status, headers });
const list = (rows: object[]) => json(rows, 200, { "Content-Range": rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0" });
function post(body: object, origin = base, session = cookie) {
  return new Request(base + "/api/account", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin, cookie: session }, body: JSON.stringify(body) });
}
const get = () => new Request(base + "/api/account", { headers: { cookie } });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("account API security boundary", () => {
  it("does not call external auth or data services if disabled", async () => {
    vi.stubEnv("RADAR_CLOUD_SYNC_ENABLED", "false");
    const mock = vi.fn(); vi.stubGlobal("fetch", mock);
    const status = await GET(get());
    expect(await status.json()).toEqual({ configured: false, account: null });
    expect(status.headers.get("cache-control")).toContain("no-store");
    expect(mock).not.toHaveBeenCalled();
  });
  it("rejects secret keys and unapproved provider destinations", async () => {
    configure(); vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_secret_unsafe");
    const mock = vi.fn(); vi.stubGlobal("fetch", mock);
    expect(await (await GET(get())).json()).toEqual({ configured: false, account: null });
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_" + "testing-key".repeat(3));
    vi.stubEnv("SUPABASE_URL", "https://other.example");
    expect(await (await GET(get())).json()).toEqual({ configured: false, account: null });
    expect(mock).not.toHaveBeenCalled();
  });
  it("blocks crossing origin and missing CSRF origin", async () => {
    configure();
    const mock = vi.fn(); vi.stubGlobal("fetch", mock);
    expect((await POST(post({ action: "sign-in" }, "https://evil.example"))).status).toBe(403);
    expect((await POST(new Request(base + "/api/account", { method: "POST", body: "{}" }))).status).toBe(403);
    expect(mock).not.toHaveBeenCalled();
  });
  it("makes a verified login cookie, never returns an access or refresh token as JSON", async () => {
    configure();
    const mock = vi.fn().mockResolvedValueOnce(json({ access_token: token, refresh_token: "secret-refresh", token_type: "bearer", expires_in: 3600 }))
      .mockResolvedValueOnce(json(verified));
    vi.stubGlobal("fetch", mock);
    const response = await POST(post({ action: "sign-in", email: verified.email, password: "fixture password" }, base, ""));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ configured: true, account: { id: userId, email: verified.email } });
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=strict");
    expect(setCookie).toContain("Max-Age=900");
    expect(setCookie).not.toContain("secret-refresh");
    expect(mock.mock.calls[0][0]).toBe(providerHost + "/auth/v1/token?grant_type=password");
    expect(mock.mock.calls[1][0]).toBe(providerHost + "/auth/v1/user");
    const requestHeaders = mock.mock.calls[1][1].headers as Headers;
    expect(requestHeaders.get("authorization")).toBe("Bearer " + token);
    expect(mock.mock.calls[1][1].redirect).toBe("manual");
  });
  it("fails closed without sending credentials to an upstream redirect destination", async () => {
    configure();
    const mock = vi.fn().mockResolvedValue(new Response(null, { status: 307, headers: { Location: "https://untrusted.example.invalid" } }));
    vi.stubGlobal("fetch", mock);
    const response = await POST(post({ action: "sign-in", email: verified.email, password: "fixture password" }, base, ""));
    expect(response.status).toBe(503);
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock.mock.calls[0][0]).toBe(providerHost + "/auth/v1/token?grant_type=password");
    expect(mock.mock.calls[0][1].redirect).toBe("manual");
    expect(response.headers.get("set-cookie")).toBeNull();
  });
  it.each([{ is_anonymous: true }, { email_confirmed_at: null }, { role: "anon" }])("denies anonymous, unconfirmed or untrusted account", async change => {
    configure();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ ...verified, ...change })));
    expect(await (await GET(get())).json()).toEqual({ configured: true, account: null });
  });
  it("rejects MFA-enrolled sign-in until the MFA flow is implemented", async () => {
    configure();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ ...verified, factors: [{ status: "verified" }] })));
    expect((await GET(get())).status).toBe(403);
  });
  it("never accesses workspace data without a verified cookie and matching account", async () => {
    configure();
    const mock = vi.fn().mockResolvedValue(json(verified)); vi.stubGlobal("fetch", mock);
    expect((await POST(post({ action: "preview-cloud", accountId: userId }, base, ""))).status).toBe(401);
    expect(mock).not.toHaveBeenCalled();
    expect((await POST(post({ action: "preview-cloud", accountId: differentId }))).status).toBe(409);
    expect(mock).toHaveBeenCalledTimes(1);
  });
  it("rejects upload without explicit confirmation or with untrusted payload fields", async () => {
    configure();
    const mock = vi.fn().mockImplementation(() => Promise.resolve(json(verified))); vi.stubGlobal("fetch", mock);
    expect((await POST(post({ action: "upload", accountId: userId, snapshot: empty }))).status).toBe(400);
    expect((await POST(post({ action: "upload", accountId: userId, confirmation: "upload-additions-only", snapshot: { ...empty, paper: "no" } }))).status).toBe(400);
    expect(mock.mock.calls.every(call => call[0] === providerHost + "/auth/v1/user")).toBe(true);
  });
  it("uploads only missing records, uses verified owner, and never overwrites conflicts", async () => {
    configure();
    const mock = vi.fn().mockResolvedValueOnce(json(verified))
      .mockResolvedValueOnce(list([{ user_id: userId, symbol }]))
      .mockResolvedValueOnce(list([{ user_id: userId, ...cloudNote }]))
      .mockResolvedValueOnce(json([{ symbol: another }]));
    vi.stubGlobal("fetch", mock);
    const result = await POST(post({ action: "upload", accountId: userId, confirmation: "upload-additions-only", snapshot: { symbols: [symbol, another], notes: [note] } }));
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ result: { savedSymbols: 1, savedNotes: 0, skippedConflicts: [symbol], failed: [] } });
    expect(mock).toHaveBeenCalledTimes(4);
    expect(mock.mock.calls[1][0]).toContain("user_id=eq." + userId);
    expect(mock.mock.calls[3][0]).toContain("on_conflict=user_id,symbol");
    expect(mock.mock.calls[3][1].headers.get("prefer")).toContain("ignore-duplicates");
    expect(JSON.parse(mock.mock.calls[3][1].body)).toEqual([{ symbol: another, user_id: userId }]);
  });
  it("rejects cross-owner responses and truncated API pages", async () => {
    configure();
    const mock = vi.fn().mockResolvedValueOnce(json(verified)).mockResolvedValueOnce(list([{ user_id: differentId, symbol }])).mockResolvedValueOnce(list([]));
    vi.stubGlobal("fetch", mock);
    expect((await POST(post({ action: "preview-cloud", accountId: userId }))).status).toBe(503);
    mock.mockResolvedValueOnce(json(verified)).mockResolvedValueOnce(json([{ user_id: userId, symbol }], 200, { "Content-Range": "0-0/201" })).mockResolvedValueOnce(list([]));
    expect((await POST(post({ action: "preview-cloud", accountId: userId }))).status).toBe(409);
  });
});

describe("account watchlist live sync",()=>{
 it("returns an empty owner watchlist without seeding notes or stocks",async()=>{
  configure();const mock=vi.fn().mockResolvedValueOnce(json(verified)).mockResolvedValueOnce(list([]));vi.stubGlobal("fetch",mock);
  const response=await GET(new Request(base+"/api/account?view=watchlist",{headers:{cookie}}));
  expect(await response.json()).toEqual({accountId:userId,symbols:[],volatileSymbols:[]});
  expect(mock.mock.calls[1][0]).toContain("user_id=eq."+userId);
  expect(mock).toHaveBeenCalledTimes(2);
 });
 it("requires explicit migration consent and rejects a different owner",async()=>{
  configure();const mock=vi.fn().mockResolvedValueOnce(json(verified)).mockResolvedValueOnce(list([])).mockResolvedValueOnce(json(verified));
  vi.stubGlobal("fetch",mock);
  expect((await POST(post({action:"watchlist-import",accountId:userId,symbols:["NVDA"]}))).status).toBe(400);
  expect((await POST(post({action:"watchlist-add",accountId:differentId,symbol:"NVDA"}))).status).toBe(409);
  expect(mock.mock.calls.every(c=>!c[1].method)).toBe(true);
 });
 it("adds and removes only the specified owner's symbol",async()=>{
  configure();const mock=vi.fn().mockResolvedValueOnce(json(verified)).mockResolvedValueOnce(list([])).mockResolvedValueOnce(new Response(null,{status:201})).mockResolvedValueOnce(list([{user_id:userId,symbol:"NVDA",category:"normal"}]))
   .mockResolvedValueOnce(json(verified)).mockResolvedValueOnce(list([{user_id:userId,symbol:"NVDA",category:"normal"}])).mockResolvedValueOnce(new Response(null,{status:204})).mockResolvedValueOnce(list([]));
  vi.stubGlobal("fetch",mock);
  expect(await (await POST(post({action:"watchlist-add",accountId:userId,symbol:"NVDA"}))).json()).toEqual({accountId:userId,symbols:["NVDA"],volatileSymbols:[]});
  expect(JSON.parse(mock.mock.calls[2][1].body)).toEqual([{user_id:userId,symbol:"NVDA"}]);
  expect(await (await POST(post({action:"watchlist-remove",accountId:userId,symbol:"NVDA"}))).json()).toEqual({accountId:userId,symbols:[],volatileSymbols:[]});
  expect(mock.mock.calls[6][0]).toContain("user_id=eq."+userId+"&symbol=eq.NVDA");
  expect(mock.mock.calls[6][1].method).toBe("DELETE");
 });
});
