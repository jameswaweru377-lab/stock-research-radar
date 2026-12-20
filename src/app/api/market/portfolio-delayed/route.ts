import {portfolioRequest,portfolioReply} from "@/lib/portfolio-request.server";
import {displaySessionChange} from "@/lib/market/display-session-change";
import {getAlpacaSnapshots} from "@/lib/market/alpaca";
import {readListingSymbols} from "@/lib/market/listing-snapshot.server";
import {lastCompletedSipSession} from "@/lib/studio/market-session";
import {canRefreshPortfolioQuotes,portfolioQuoteRefreshMs,selectDelayedMark,type DelayedPortfolioMark} from "@/lib/portfolio-delayed";

export const dynamic = "force-dynamic";
const reply=(status:string, code=200)=>portfolioReply({status},code);
type PriceResult={status:"ok";marks:Record<string,DelayedPortfolioMark>;recognized:string[];source:string;adjustmentMethod:"raw";retrievedAt:string};
let recent:{key:string;at:number;value:Promise<PriceResult>} | undefined;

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
  try {
    const symbols=await portfolioRequest(request);
    if(symbols instanceof Response)return symbols;
    const now=Date.now();
    if (!canRefreshPortfolioQuotes(now)) return reply("closed");
    const key=symbols.join(",");
    if (!recent || recent.key!==key || now-recent.at>=portfolioQuoteRefreshMs) recent={key,at:now,value:load(symbols,now)};
    return portfolioReply(await recent.value);
  } catch { return reply("unavailable",503); }
}
