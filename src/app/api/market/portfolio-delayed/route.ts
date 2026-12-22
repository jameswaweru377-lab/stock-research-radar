import {businessKind,type BusinessKind} from "@/lib/business-color";
import {portfolioRequest,portfolioReply} from "@/lib/portfolio-request.server";
import {displaySessionChange} from "@/lib/market/display-session-change";
import {listingDisplayQuote} from "@/lib/market/display-quote";
import {getAlpacaSnapshots} from "@/lib/market/alpaca";
import {readListingSymbols} from "@/lib/market/listing-snapshot.server";
import {lastCompletedSipSession} from "@/lib/studio/market-session";
import {canRefreshPortfolioQuotes,isRecentPortfolioClose,portfolioCloseRefreshMs,portfolioQuoteRefreshMs,selectDelayedMark,type DelayedPortfolioMark,type PortfolioCompletedChange} from "@/lib/portfolio-delayed";

export const dynamic = "force-dynamic";
const reply=(status:string, code=200)=>portfolioReply({status},code);
type PriceResult={status:"ok";marks:Record<string,DelayedPortfolioMark>;recognized:string[];businessGroups:Record<string,BusinessKind>;source:string;adjustmentMethod:"raw";retrievedAt:string;completed:PortfolioCompletedChange};
let recent:{key:string;at:number;value:Promise<PriceResult>} | undefined;

async function load(symbols:string[],now:number):Promise<PriceResult> {
  const listing = await readListingSymbols(symbols);
  const at=new Date(now);
  const lastCompleted=lastCompletedSipSession(at);
  if (!listing || !isRecentPortfolioClose(listing.session,now)) throw new Error("Listing data unavailable.");
  const allowed=new Set(symbols);
  const recognized=[...new Set(listing.rows.map(r=>r.symbol).filter(symbol=>allowed.has(symbol)))];
  // Reuse the same bounded listing read already required for price evidence.
  const businessGroups=Object.fromEntries(listing.rows.flatMap(row=>{
    if(!allowed.has(row.symbol))return [];
    const industry=businessKind(row.symbol,row.industry?.description);
    return [[row.symbol,row.etf?"rest":industry==="rest"?businessKind(row.symbol,row.sector):industry] as const];
  }));
  const closeChanges=Object.fromEntries(listing.rows.flatMap(row=>{
    if(!allowed.has(row.symbol)||row.session?.date!==listing.session)return [];
    const quote=listingDisplayQuote(row.symbol,row.session);
    const bps=quote?.changePercent==null?null:Math.round(quote.changePercent*100);
    return bps!==null&&Number.isSafeInteger(bps)?[[row.symbol,bps]]:[];
  }));
  const closes=Object.fromEntries(listing.rows.flatMap(row=>{
    if(!allowed.has(row.symbol)||row.session?.date!==listing.session)return [];
    const quote=listingDisplayQuote(row.symbol,row.session);
    if(!quote)return [];
    const previousClose=quote.change===null?null:quote.price-quote.change;
    return [[row.symbol,{close:quote.price,...(previousClose!==null&&Number.isFinite(previousClose)&&previousClose>0?{previousClose}:{})}]];
  }));
  const completed:PortfolioCompletedChange={session:listing.session,changes:closeChanges,closes,source:"Alpaca SIP daily",adjustmentMethod:"split"};
  // Use the existing listing snapshot for saved closes, even outside the delayed trading window.
  const latest=recognized.length && listing.session===lastCompleted && canRefreshPortfolioQuotes(now)
    ? await getAlpacaSnapshots(recognized,"delayed_sip").catch(()=>({} as Awaited<ReturnType<typeof getAlpacaSnapshots>>)):{};
  const checked=Date.now();
  const marks:Record<string,DelayedPortfolioMark>={};
  if (canRefreshPortfolioQuotes(checked)) {
    for (const symbol of recognized) {
      const quote=latest[symbol];
      const mark=selectDelayedMark(quote?.marketEvidence,checked);
      if (mark) {
        const change=displaySessionChange(mark.price, mark.asOf, "delayed_sip", quote);
        const bps=change ? Math.round(change.percent * 100) : null;
        if(bps!==null && Number.isSafeInteger(bps) && typeof quote?.previousClose==="number"){
            mark.dayChangeBps=bps;
            mark.previousClose=quote.previousClose;
          }
        marks[symbol]=mark;
      }
    }
  }
  return {status:"ok",marks,recognized,businessGroups,completed,source:"Alpaca delayed SIP",adjustmentMethod:"raw",retrievedAt:new Date(checked).toISOString()};
}
export async function POST(request:Request) {
  try {
    const symbols=await portfolioRequest(request);
    if(symbols instanceof Response)return symbols;
    const now=Date.now();
    const live=canRefreshPortfolioQuotes(now),session=lastCompletedSipSession(new Date(now));
    const key=symbols.join(",")+"|"+session+"|"+live;
    const ttl=live?portfolioQuoteRefreshMs:portfolioCloseRefreshMs;
    if (!recent || recent.key!==key || now<recent.at || now-recent.at>=ttl) recent={key,at:now,value:load(symbols,now)};
    return portfolioReply(await recent.value);
  } catch { return reply("unavailable",503); }
}
