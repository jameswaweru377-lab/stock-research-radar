import { accessCookie, ownerFor, privateEnabled } from "@/lib/private-session";
import { validCryptoPair, validCryptoInterval } from "../../../../lib/market/crypto-market";
import { readCryptoMarket, readCryptoQuotes } from "@/lib/market/crypto-market.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = {"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const unavailable = (reason:string, status:number) => Response.json({status:"unavailable",reason},{status,headers});
export async function GET(request: Request) {
  const url = new URL(request.url);
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (!privateEnabled() || (site !== null && site !== "same-origin" && site !== "none") || (origin && origin !== url.origin))
    return unavailable("Crypto data access is not authorized.",403);
  const view = url.searchParams.get("view") ?? "chart";
  if (view !== "chart" && view !== "quotes") return unavailable("Unsupported crypto market view.",400);
  const symbol = url.searchParams.get("symbol") ?? "BTC/USD";
  const interval = url.searchParams.get("interval") ?? "1m";
  if (!validCryptoPair(symbol) || !validCryptoInterval(interval)) return unavailable("Unsupported crypto pair or interval.",400);
  const cookies = request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"=")) ?? [];
  const token = cookies.length === 1 ? cookies[0].slice(accessCookie.length+1) : null;
  try {
    if (!token || !await ownerFor(token)) return unavailable("Sign in to view crypto market data.",401);
    const reading = view === "quotes" ? await readCryptoQuotes() : await readCryptoMarket(symbol,interval);
    return Response.json(reading,{headers,status:reading.status==="unavailable"?(reading.rateLimited?429:503):200});
  } catch {
    return unavailable("Crypto market connection is temporarily unavailable.",503);
  }
}
