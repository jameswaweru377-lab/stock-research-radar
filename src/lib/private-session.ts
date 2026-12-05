import { NextResponse } from "next/server";
import { fetchWithoutRedirect } from "./fetch-without-redirect";

export const privateEnabled = () => process.env.RADAR_PRIVATE_SITE_ENABLED === "true";
export const accessCookie = process.env.NODE_ENV === "production" ? "__Host-radar-access" : "radar-access";
export const refreshCookie = process.env.NODE_ENV === "production" ? "__Host-radar-refresh" : "radar-refresh";
export const pkceCookie = process.env.NODE_ENV === "production" ? "__Host-radar-pkce" : "radar-pkce";
export const sessionLifetime = 60 * 60 * 24 * 30;
export const cookieOptions = (maxAge: number) => ({ path: "/", httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, maxAge });
export function authConfig() {
  const base = process.env.SUPABASE_URL?.trim().replace(/\/$/, "") ?? "";
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  return /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(base) && /^sb_publishable_[A-Za-z0-9_-]{20,200}$/.test(key) ? {base,key} : null;
}
export function isOwner(id: unknown) { return typeof id === "string" && !!process.env.RADAR_INVESTMENT_OWNER_ID && id === process.env.RADAR_INVESTMENT_OWNER_ID; }
export function validAccess(value: unknown): value is string { return typeof value === "string" && value.length <= 3500 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value); }
export function validRefresh(value: unknown): value is string { return typeof value === "string" && /^[A-Za-z0-9_-]{10,500}$/.test(value); }
export type Session = {access_token: string; refresh_token: string; expires_in: number};
export function validSession(s: unknown): s is Session {
  if (!s || typeof s !== "object") return false;
  const v = s as Record<string,unknown>;
  return validAccess(v.access_token) && validRefresh(v.refresh_token) && typeof v.expires_in === "number" && Number.isFinite(v.expires_in) && v.expires_in > 0;
}
export async function authRequest(path: string, body?: object, token?: string) {
  const cfg = authConfig(); if (!cfg) throw new Error("Authentication unavailable");
  return fetchWithoutRedirect(cfg.base + "/auth/v1/" + path, { method: body ? "POST" : "GET", headers: {apikey:cfg.key, ...(token ? {Authorization:"Bearer "+token}:{}), ...(body?{"Content-Type":"application/json"}:{})}, ...(body?{body:JSON.stringify(body)}:{}), cache:"no-store", signal:AbortSignal.timeout(9000) });
}
export async function ownerFor(token: unknown) {
  if (!validAccess(token)) return null;
  const r = await authRequest("user",undefined,token);
  if (r.status === 401 || r.status === 403) return null;
  if (!r.ok) throw new Error("Authentication temporarily unavailable");
  const u = await r.json();
  if (!isOwner(u.id) || u.is_anonymous !== false || u.role !== "authenticated" || !Number.isFinite(Date.parse(u.email_confirmed_at)) || (Array.isArray(u.factors) && u.factors.some((f:{status?:unknown})=>f.status==="verified"))) return null;
  return { id: u.id as string, email: String(u.email), name: typeof u.user_metadata?.full_name === "string" ? u.user_metadata.full_name.slice(0,100) : null };
}
export function setSession(response: NextResponse, session: Session) {
  response.cookies.set(accessCookie,session.access_token,cookieOptions(Math.min(sessionLifetime,Math.floor(session.expires_in))));
  response.cookies.set(refreshCookie,session.refresh_token,cookieOptions(sessionLifetime));
  return response;
}
export function clearSessionCookies(response: NextResponse) {
  response.cookies.set(accessCookie,"",cookieOptions(0)); response.cookies.set(refreshCookie,"",cookieOptions(0)); return response;
}
export function noCache(response: NextResponse) { response.headers.set("Cache-Control","private, no-store, max-age=0"); return response; }
export function allowedOrigin(url: URL) {
  return (url.protocol === "https:" && ["stock-research-radar.vercel.app","stock-research-radar-git-main-james-wawerus-projects.vercel.app","stock-research-radar-james-wawerus-projects.vercel.app","stock-research-radar.jameswaweru377.workers.dev"].includes(url.hostname)) || (process.env.NODE_ENV !== "production" && url.origin === "http://localhost:3000");
}
