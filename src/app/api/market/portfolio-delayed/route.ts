import {accessCookie,ownerFor,privateEnabled} from "@/lib/private-session";
import {displaySessionChange} from "@/lib/market/display-session-change";
import {getAlpacaSnapshots} from "@/lib/market/alpaca";
import {readListingSymbols} from "@/lib/market/listing-snapshot.server";
import {lastCompletedSipSession} from "@/lib/studio/market-session";
import {canRefreshPortfolioQuotes,exactHoldingTicker,portfolioQuoteMaxSymbols,portfolioQuoteRefreshMs,selectDelayedMark,type DelayedPortfolioMark} from "@/lib/portfolio-delayed";

export const dynamic = "force-dynamic";
const headers = {"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const reply = (status:string, code=200) => Response.json({status},{status:code,headers});
const bodyLimit=1024;
type PriceResult={status:"ok";marks:Record<string,DelayedPortfolioMark>;recognized:string[];source:string;adjustmentMethod:"raw";retrievedAt:string};
let recent:{key:string;at:number;value:Promise<PriceResult>} | undefined;

async function symbolsOnly(request:Request) {
  const type=request.headers.get("content-type")?.split(";")[0].trim();
  if (type !== "application/json" || Number(request.headers.get("content-length")) > bodyLimit || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8",{fatal:true});
  let length=0, text="";
  try {
    for (;;) {
      const part=await reader.read();
      if (part.done) break;
      length+=part.value.byteLength;
      if (length > bodyLimit) { await reader.cancel(); return null; }
      text+=decoder.decode(part.value,{stream:true});
    }
    text+=decoder.decode();
    const payload:unknown=JSON.parse(text);
    if (!payload || typeof payload !== "object" || Array.isArray(payload) || Object.keys(payload).join() !== "symbols") return null;
    const {symbols}=payload as {symbols?:unknown};
    if (!Array.isArray(symbols) || !symbols.length || symbols.length > portfolioQuoteMaxSymbols
      || !symbols.every((s):s is string=>typeof s==="string" && exactHoldingTicker(s)!==null)) return null;
    return [...new Set(symbols)].sort();
  } catch { return null; }
  finally { reader.releaseLock(); }
}
async function load(symbols:string[],now:number):Promise<PriceResult> {
  const listing = await readListingSymbols(symbols);
  const at=new Date(now);
  // A listing observation must cover the latest completed SIP session to qualify.
  if (!listing || listing.session !== lastCompletedSipSession(at)) throw new Error("Listing data unavailable.");
  const allowed=new Set(symbols);
  const recognized=[...new Set(listing.rows.map(r=>r.symbol).filter(symbol=>allowed.has(symbol)))];
  const latest=recognized.length ? await getAlpacaSnapshots(recognized,"delayed_sip") : {};
  const checked=Date.now();
  const marks:Record<string,DelayedPortfolioMark>={};
  if (canRefreshPortfolioQuotes(checked)) {
    for (const symbol of recognized) {
      const quote=latest[symbol];
      const mark=selectDelayedMark(quote?.marketEvidence,checked);
      if (mark) {
        const change=displaySessionChange(mark.price, mark.asOf, "delayed_sip", quote);
        const bps=change ? Math.round(change.percent * 100) : null;
        if(bps!==null && Number.isSafeInteger(bps)) mark.dayChangeBps=bps;
        marks[symbol]=mark;
      }
    }
  }
  return {status:"ok",marks,recognized,source:"Alpaca delayed SIP",adjustmentMethod:"raw",retrievedAt:new Date(checked).toISOString()};
}
export async function POST(request:Request) {
  const site=request.headers.get("sec-fetch-site");
  if (!privateEnabled() || request.headers.get("origin") !== new URL(request.url).origin || (site && site!=="same-origin")) return reply("denied",403);
  try {
    const tokens=(request.headers.get("cookie") ?? "").split(";").map(c=>c.trim()).filter(c=>c.startsWith(accessCookie+"="));
    if (tokens.length!==1 || !await ownerFor(tokens[0].slice(accessCookie.length+1))) return reply("denied",401);
    const symbols=await symbolsOnly(request);
    if (!symbols) return reply("invalid",400);
    const now=Date.now();
    if (!canRefreshPortfolioQuotes(now)) return reply("closed");
    const key=symbols.join(",");
    if (!recent || recent.key!==key || now-recent.at>=portfolioQuoteRefreshMs) recent={key,at:now,value:load(symbols,now)};
    return Response.json(await recent.value,{headers});
  } catch { return reply("unavailable",503); }
}
