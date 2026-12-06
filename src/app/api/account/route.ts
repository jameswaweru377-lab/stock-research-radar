import { NextResponse } from "next/server";
import { fetchWithoutRedirect } from "../../../lib/fetch-without-redirect";
import { accessCookie, privateEnabled, isOwner, validSession, setSession, clearSessionCookies } from "../../../lib/private-session";
import { readActualInvestment } from "../../../lib/actual-investment";
import { getAlpacaSnapshots } from "../../../lib/market/alpaca";
import { parseHoldingTickerRequest } from "../../../lib/holding-quote-request";
import { normalizeSymbol } from "../../../lib/data/symbol";
import { researchSymbols } from "../../../lib/data/seed";
import { cloudRowLimit, parseCloudSnapshot, planWorkspaceImport, type WorkspaceSnapshot } from "../../../lib/cloud-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const cookiePath = "/api/account";
const cookieName = process.env.NODE_ENV === "production" ? "__Secure-radar-account" : "radar-account";
const maxSessionSeconds = 900;
const maxBody = 1_000_000;
const noStore = { "Cache-Control": "private, no-store, max-age=0", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff" };
type Config = { base: string; publishable: string };
type VerifiedAccount = { id: string; email: string; token: string; name: string|null; avatar: string|null };
class AccountError extends Error { constructor(message: string, public status = 400) { super(message); } }

function config(): Config | null {
  const base = process.env.SUPABASE_URL?.trim().replace(/\/$/, "") ?? "";
  const publishable = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  return process.env.RADAR_CLOUD_SYNC_ENABLED === "true" &&
    /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(base) &&
    /^sb_publishable_[A-Za-z0-9_-]{20,200}$/.test(publishable) ? { base, publishable } : null;
}
function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: noStore }); }
function cookieOptions(maxAge: number) {
  return { path: cookiePath, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const, maxAge };
}
function clearSession(response: NextResponse) { response.cookies.set(cookieName, "", cookieOptions(0)); return clearSessionCookies(response); }
function validToken(value: unknown): value is string {
  return typeof value === "string" && value.length <= 3500 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);
}
function requestToken(request: Request) {
  const parts = (request.headers.get("cookie") ?? "").split(";").map(part => part.trim());
  const modern = parts.find(part => part.startsWith(accessCookie + "="))?.slice(accessCookie.length + 1);
  const value = modern ?? (!privateEnabled() ? parts.find(part => part.startsWith(cookieName + "="))?.slice(cookieName.length + 1) : undefined);
  return validToken(value) ? value : null;
}
function sameOrigin(request: Request, required: boolean) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  return (!required && origin === null || origin === new URL(request.url).origin) &&
    (fetchSite === null || fetchSite === "same-origin");
}
async function provider(cfg: Config, path: string, token?: string, init: RequestInit = {}) {
  // All paths are built from fixed endpoints and validated data; no arbitrary destinations.
  const headers = new Headers(init.headers);
  headers.set("apikey", cfg.publishable);
  headers.set("Accept", "application/json");
  if (token) headers.set("Authorization", "Bearer " + token);
  if (init.body) headers.set("Content-Type", "application/json");
  try {
    return await fetchWithoutRedirect(cfg.base + path, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(9000) });
  } catch { throw new AccountError("The account provider is unavailable. Your local data remains unchanged.", 503); }
}
async function verifyAccount(cfg: Config, token: string | null): Promise<VerifiedAccount | null> {
  if (!token) return null;
  const response = await provider(cfg, "/auth/v1/user", token);
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new AccountError("Account verification is unavailable.", 503);
  const user = await response.json();
  if (typeof user?.id !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(user.id) ||
      user.is_anonymous !== false || user.role !== "authenticated" ||
      typeof user.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) || user.email.length > 254 ||
      typeof user.email_confirmed_at !== "string" || !Number.isFinite(Date.parse(user.email_confirmed_at))) return null;
  // This simple personal-account flow does not implement MFA. Never downgrade an enrolled account.
  if (Array.isArray(user.factors) && user.factors.some((factor: { status?: unknown }) => factor?.status === "verified")) {
    throw new AccountError("This account requires multi-factor sign-in, which is not supported by this workspace.", 403);
  }
  if (privateEnabled() && !isOwner(user.id)) return null;
  let avatar:string|null=null;
  try { const url=new URL(user.user_metadata?.avatar_url); if(url.protocol==="https:"&&url.hostname==="lh3.googleusercontent.com") avatar=url.href; } catch {}
  const name=typeof user.user_metadata?.full_name==="string"?user.user_metadata.full_name.slice(0,100):null;
  return { id: user.id, email: user.email, token, name, avatar };
}
function accountInfo(user: VerifiedAccount | null) { return user ? { id: user.id, email: user.email, ...(user.name ? {name:user.name} : {}), ...(user.avatar ? {avatar:user.avatar} : {}) } : null; }
async function bodyJson(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.toLowerCase().match(/^application\/json(?:\s*;|$)/)) throw new AccountError("JSON is required.", 415);
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > maxBody) throw new AccountError("Request is too large.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new AccountError("A request body is required.");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBody) { await reader.cancel(); throw new AccountError("Request is too large.", 413); }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch (error) {
    if (error instanceof AccountError) throw error;
    throw new AccountError("Request JSON is invalid.");
  } finally { reader.releaseLock(); }
}
async function signIn(cfg: Config, body: Record<string, unknown>) {
  const email = body.email;
  const password = body.password;
  if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" || password.length < 1 || password.length > 256) throw new AccountError("Enter a valid email and password.");
  const response = await provider(cfg, "/auth/v1/token?grant_type=password", undefined, { method: "POST", body: JSON.stringify({ email, password }) });
  if (!response.ok) throw new AccountError(response.status === 429 ? "Too many sign-in attempts. Try again later." : "Sign-in failed or is unavailable.", response.status === 429 ? 429 : 401);
  const session = await response.json();
  if (!validToken(session?.access_token) || !Number.isFinite(session?.expires_in) || session.expires_in < 1 || session.token_type?.toLowerCase() !== "bearer") throw new AccountError("Invalid account session response.", 503);
  const user = await verifyAccount(cfg, session.access_token);
  if (!user) throw new AccountError("This account cannot sign in here.", 403);
  const output = json({ configured: true, account: accountInfo(user) });
  if (isOwner(user.id) && validSession(session)) return setSession(output, session);
  output.cookies.set(cookieName, session.access_token, cookieOptions(Math.min(maxSessionSeconds, Math.floor(session.expires_in))));
  return output;
}
async function readCloud(cfg: Config, user: VerifiedAccount): Promise<WorkspaceSnapshot> {
  const limit = cloudRowLimit + 1;
  const query = "&user_id=eq." + encodeURIComponent(user.id) + "&order=symbol.asc&limit=" + limit;
  const [watchlist, notes] = await Promise.all([
    provider(cfg, "/rest/v1/radar_watchlist_items?select=user_id,symbol" + query, user.token, { headers: { Prefer: "count=exact" } }),
    provider(cfg, "/rest/v1/radar_research_notes?select=user_id,symbol,stage,note" + query, user.token, { headers: { Prefer: "count=exact" } }),
  ]);
  if (!watchlist.ok || !notes.ok) throw new AccountError("Cloud storage is not ready or authorized. Your local data remains unchanged.", 503);
  const symbolRows = await watchlist.json();
  const noteRows = await notes.json();
  if (!Array.isArray(symbolRows) || !Array.isArray(noteRows) || symbolRows.some(row => row?.user_id !== user.id) ||
    noteRows.some(row => row?.user_id !== user.id)) throw new AccountError("The account provider returned inconsistent ownership data.", 503);
  // Require an exact count to avoid importing a truncated page if the provider
  // has a lower project-level row limit than our requested bound.
  function complete(response: Response, rows: unknown[]) {
    const count = response.headers.get("content-range")?.match(/\/(\d+)$/)?.[1];
    return count !== undefined && Number(count) === rows.length && rows.length <= cloudRowLimit;
  }
  if (!complete(watchlist, symbolRows) || !complete(notes, noteRows)) {
    throw new AccountError("Cloud workspace is incomplete or exceeds its supported limit. Nothing was uploaded or imported.", 409);
  }
  try {
    return parseCloudSnapshot({
      symbols: symbolRows.map(row => row.symbol),
      notes: noteRows.map(row => ({ symbol: row.symbol, stage: row.stage, note: row.note })),
    });
  } catch { throw new AccountError("Cloud data exceeds supported limits or contains unsupported values. No upload or import was performed.", 409); }
}
async function readWatchlistOnly(cfg: Config, user: VerifiedAccount) {
  const res = await provider(cfg, "/rest/v1/radar_watchlist_items?select=user_id,symbol&user_id=eq." + encodeURIComponent(user.id) + "&order=symbol.asc&limit=201", user.token, {headers:{Prefer:"count=exact"}});
  if (!res.ok) throw new AccountError("Watchlist unavailable.",503);
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length > cloudRowLimit || Number(res.headers.get("content-range")?.match(/\/(\d+)$/)?.[1]) !== rows.length || rows.some(r=>r.user_id!==user.id)) throw new AccountError("Incomplete watchlist.",503);
  return parseCloudSnapshot({symbols:rows.map(r=>r.symbol),notes:[]}).symbols;
}
async function changeWatchlist(cfg:Config,user:VerifiedAccount,body:Record<string,unknown>) {
  const current=await readWatchlistOnly(cfg,user);
  const action=body.action;
  const incoming=action==="watchlist-import"?body.symbols:[body.symbol];
  if(!Array.isArray(incoming)||incoming.length>cloudRowLimit||incoming.some(s=>typeof s!=="string"||normalizeSymbol(s)!==s)) throw new AccountError("Invalid watchlist symbols.");
  if(action==="watchlist-import"&&body.confirmation!=="import-browser-watchlist") throw new AccountError("Explicit browser import confirmation required.");
  const additions=[...new Set(incoming as string[])].filter(s=>!current.includes(s));
  if(action==="watchlist-remove"){
    const res=await provider(cfg,"/rest/v1/radar_watchlist_items?user_id=eq."+encodeURIComponent(user.id)+"&symbol=eq."+encodeURIComponent(incoming[0] as string),user.token,{method:"DELETE"});
    if(!res.ok)throw new AccountError("Could not remove watchlist symbol.",503);
  }else if(additions.length){
    if(current.length+additions.length>cloudRowLimit)throw new AccountError("Watchlist limit reached.",409);
    const res=await provider(cfg,"/rest/v1/radar_watchlist_items?on_conflict=user_id,symbol",user.token,{method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=minimal"},body:JSON.stringify(additions.map(symbol=>({user_id:user.id,symbol})))});
    if(!res.ok)throw new AccountError("Could not save watchlist.",503);
  }
  return readWatchlistOnly(cfg,user);
}
async function uploadCloud(cfg: Config, user: VerifiedAccount, incoming: WorkspaceSnapshot) {
  const existing = await readCloud(cfg, user);
  let plan: ReturnType<typeof planWorkspaceImport>;
  try { plan = planWorkspaceImport(existing, incoming); }
  catch { throw new AccountError("The combined workspace exceeds the supported account limit. No upload was performed.", 409); }
  const result = { savedSymbols: 0, savedNotes: 0, skippedConflicts: plan.conflicts, failed: [] as string[] };
  async function insert(table: "radar_watchlist_items" | "radar_research_notes", rows: object[], label: string) {
    if (!rows.length) return 0;
    try {
      const response = await provider(cfg, "/rest/v1/" + table + "?on_conflict=user_id,symbol&select=symbol", user.token, {
        method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation,missing=default" },
        body: JSON.stringify(rows.map(row => ({ ...row, user_id: user.id }))),
      });
      if (!response.ok) throw new Error();
      const inserted: unknown = await response.json();
      if (!Array.isArray(inserted) || inserted.length > rows.length) throw new Error();
      return inserted.length;
    } catch { result.failed.push(label); return 0; }
  }
  result.savedSymbols = await insert("radar_watchlist_items", plan.addedSymbols.map(symbol => ({ symbol })), "watchlist");
  result.savedNotes = await insert("radar_research_notes", plan.addedNotes, "research notes");
  return result;
}
function failure(error: unknown) {
  return error instanceof AccountError ? json({ error: error.message }, error.status) : json({ error: "Account request failed safely. Refresh account status before retrying." }, 503);
}

export async function GET(request: Request) {
  if (!sameOrigin(request, false)) return json({ error: "Cross-origin requests are not accepted." }, 403);
  const view = new URL(request.url).searchParams.get("view");
  const investment = view === "investment" || view === "investment-quotes";
  const cfg = config();
  if (!cfg) return investment ? json({ error: "Private investment connection is not configured." }, 503) : clearSession(json({ configured: false, account: null }));
  try {
    const token = requestToken(request);
    const user = await verifyAccount(cfg, token);
    if (investment) {
      if (!user) return clearSession(json({ error: "Sign in to view your investments." }, 401));
      if (!process.env.RADAR_INVESTMENT_OWNER_ID || user.id !== process.env.RADAR_INVESTMENT_OWNER_ID) return json({ error: "Private investment access is unavailable for this account." }, 403);
      if (view === "investment-quotes") {
        if (process.env.RADAR_INVESTMENT_ENABLED !== "true") return json({ error: "Private investment connection is not configured." }, 503);
        // Fixed public research universe, independent of personal portfolio contents.
        try { return json({ quotes: await getAlpacaSnapshots([...researchSymbols]), retrievedAt: new Date().toISOString(), source: "Alpaca IEX" }); }
        catch { return json({ error: "Independent market prices are unavailable." }, 503); }
      }
      try { return json(await readActualInvestment()); }
      catch { return json({ error: "Private investment source is unavailable or not configured." }, 503); }
    }
    if(view==="watchlist"){if(!user)return json({error:"Sign in to access your watchlist."},401);return json({accountId:user.id,symbols:await readWatchlistOnly(cfg,user)});}
    const output = json({ configured: true, account: accountInfo(user) });
    return user ? output : clearSession(output);
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request, true)) return json({ error: "Cross-origin requests are not accepted." }, 403);
  const cfg = config();
  if (!cfg) return clearSession(json({ error: "Cloud accounts are not configured. Continue using your local workspace." }, 503));
  try {
    const body = await bodyJson(request);
    if (body.action === "sign-in") return await signIn(cfg, body);
    const token = requestToken(request);
    if (body.action === "sign-out") {
      // Discard our cookie even if provider logout fails. Local scope never signs out other devices.
      const user = await verifyAccount(cfg, token).catch(() => null);
      if (user && body.accountId !== user.id) return json({ error: "Account changed. Reload account status." }, 409);
      let revoked = false;
      if (token) {
        try { revoked = (await provider(cfg, "/auth/v1/logout?scope=local", token, { method: "POST" })).ok; }
        catch { /* local cookies are cleared even if the provider is unavailable */ }
      }
      return clearSession(json({ configured: true, account: null, providerSessionRevoked: revoked }));
    }
    const user = await verifyAccount(cfg, token);
    if (!user) return clearSession(json({ error: "Sign in again before syncing your workspace." }, 401));
    if (body.action === "investment-quotes") {
      if (!process.env.RADAR_INVESTMENT_OWNER_ID || user.id !== process.env.RADAR_INVESTMENT_OWNER_ID) return json({ error: "Private investment access is unavailable for this account." }, 403);
      if (process.env.RADAR_INVESTMENT_ENABLED !== "true") return json({ error: "Private investment connection is not configured." }, 503);
      const symbols = parseHoldingTickerRequest(body.symbols);
      if (!symbols) return json({ error: "Unsupported ticker list." }, 400);
      try {
        // Owner-authorized ticker-only requests. No quantities, balances or transaction details go upstream.
        const batches: string[][] = [];
        for (let i=0;i<symbols.length;i+=30) batches.push(symbols.slice(i,i+30));
        const results = await Promise.all(batches.map(batch=>getAlpacaSnapshots(batch).catch(()=>({}))));
        const quotes = Object.assign({},...results);
        return json({ quotes, retrievedAt: new Date().toISOString(), source: "Alpaca IEX" });
      } catch { return json({ error: "Independent market prices are unavailable." }, 503); }
    }
    if (body.accountId !== user.id) throw new AccountError("Account changed. Reload account status before syncing.", 409);
    if (["watchlist-add","watchlist-remove","watchlist-import"].includes(String(body.action))) return json({accountId:user.id,symbols:await changeWatchlist(cfg,user,body)});
    if (body.action === "preview-cloud") return json({ snapshot: await readCloud(cfg, user) });
    if (body.action === "upload") {
      if (body.confirmation !== "upload-additions-only") throw new AccountError("Explicit upload confirmation is required.");
      let snapshot: WorkspaceSnapshot;
      try { snapshot = parseCloudSnapshot(body.snapshot); }
      catch { throw new AccountError("The supplied workspace is invalid. No upload was performed."); }
      return json({ result: await uploadCloud(cfg, user, snapshot) });
    }
    throw new AccountError("Unsupported account action.");
  } catch (error) { return failure(error); }
}
