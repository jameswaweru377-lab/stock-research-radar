import { accessCookie, ownerFor, privateEnabled } from "../../../lib/private-session";
import { getExtendedMovers } from "../../../lib/market/extended-movers.server";
import { withMoverWindows } from "../../../lib/market/mover-windows.server";
import {readExtendedPage} from "../../../lib/market/extended-listings.server";
import {readListingFacts} from "../../../lib/market/listing-snapshot.server";
import {getAlpacaMarketMovers,type MarketMoversResult,type MarketMover} from "../../../lib/market/alpaca-movers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store, max-age=0", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  const fail = (status: number) => Response.json({ status: "unavailable", reason: status === 401 ? "Sign in to view private market movers." : "Please refresh the page and sign in again to see movers." }, { status, headers });
  const afterHours=url.searchParams.get("session")==="after-hours";
  const extended = url.searchParams.get("session") === "extended";
  const windowView = url.searchParams.get("view") === "windows";
  const allowedQuery = ["", "?session=extended", "?view=windows", "?session=extended&view=windows","?session=after-hours"];
  if (!allowedQuery.includes(url.search) || !privateEnabled() || (site !== null && site !== "same-origin" && site !== "none") || (origin && origin !== url.origin)) return fail(403);
  try {
    const token = request.headers.get("cookie")?.split(";").map(value => value.trim()).find(value => value.startsWith(accessCookie + "="))?.slice(accessCookie.length + 1);
    if (!await ownerFor(token)) return fail(401);
    if(afterHours){
      const [up,down]=await Promise.all([readExtendedPage("after-hours",{quick:"gainers"}),readExtendedPage("after-hours",{quick:"losers"})]);
      const data=up?.status==="ok"?up:down?.status==="ok"?down:null;
      if(!data)return Response.json({status:"unavailable",scope:"after-hours-snapshot",reason:"After-hours snapshot unavailable."},{status:503,headers});
      const rows=(value:typeof up):MarketMover[]=>value?.status==="ok"&&value.session===data.session?value.rows.filter(r=>r.change!==null&&r.regularClose!==null).map(r=>({symbol:r.symbol,name:r.name,exchange:"",price:r.price,change:r.price-r.regularClose!,percentChange:r.change!,volume:r.volume,turnover:r.dollarVolume,facts:r.facts,splitAdjusted:false,observationAt:r.lastBar})):[];
      const result:MarketMoversResult={status:"ok",marketContext:data.marketContext,scope:"after-hours-snapshot",source:"Precomputed delayed SIP after-hours listings",feed:"SIP",session:"after-hours",sessionDate:data.session,lastUpdated:data.asOf,checkedAt:data.retrievedAt,coverage:{activeUsEquityAssets:data.total,eligibleCommonStocks:0,returnedSnapshots:data.symbolsWithTrades,freshTrades:0,staleOrInvalid:0,missingSnapshots:0,excludedAssets:0,splitAdjustedStocks:0,corporateActionsVerified:false},gainers:rows(up),losers:rows(down),reason:null};
      return Response.json(result,{headers});
    }
    const live = await (extended ? getExtendedMovers() : getAlpacaMarketMovers());
    const result = windowView ? await withMoverWindows(live).catch(() => live) : await withSavedFacts(live);
    return Response.json(result, { status: result.status === "ok" ? 200 : 503, headers });
  } catch {
    return Response.json({ status: "unavailable", reason: "Live market-movers data is temporarily unavailable." }, { status: 503, headers });
  }
}

/** Live movers stay live. Slow-changing facts (shares outstanding, news, market direction)
 * come from the saved listings snapshot and are labelled with their own time. */
async function withSavedFacts(result:MarketMoversResult):Promise<MarketMoversResult>{
  if(result.status!=="ok")return result;
  try{
    const symbols=[...new Set([...result.gainers,...result.losers].map(row=>row.symbol))];
    const chunks:string[][]=[];for(let i=0;i<symbols.length;i+=30)chunks.push(symbols.slice(i,i+30));
    const reads=await Promise.all(chunks.map(chunk=>readListingFacts(chunk).catch(()=>null)));
    const saved=reads.flatMap(read=>read?.rows??[]);
    const facts=new Map(saved.filter(row=>row.facts).map(row=>[row.symbol,row.facts!]));
    // The consolidated screener sends tickers only; names come from the saved listings.
    const names=new Map(saved.filter(row=>row.name).map(row=>[row.symbol,row.name]));
    const context=reads.find(read=>read?.marketContext)?.marketContext;
    const add=(rows:MarketMover[])=>rows.map(row=>({...row,name:row.name===row.symbol?names.get(row.symbol)??row.name:row.name,...(facts.has(row.symbol)?{facts:facts.get(row.symbol)}:{})}));
    return {...result,marketContext:result.marketContext??context,gainers:add(result.gainers),losers:add(result.losers)};
  }catch{return result;}
}
