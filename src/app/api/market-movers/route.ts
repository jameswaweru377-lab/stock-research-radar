import { accessCookie, ownerFor, privateEnabled } from "../../../lib/private-session";
import { getExtendedMovers } from "../../../lib/market/extended-movers.server";
import { withMoverWindows } from "../../../lib/market/mover-windows.server";
import {readExtendedPage} from "../../../lib/market/extended-listings.server";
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
      const [up,down]=await Promise.all([readExtendedPage("after-hours",{quick:"gainers",thin:"1"}),readExtendedPage("after-hours",{quick:"losers",thin:"1"})]);
      const data=up?.status==="ok"?up:down?.status==="ok"?down:null;
      if(!data)return Response.json({status:"unavailable",scope:"after-hours-snapshot",reason:"After-hours snapshot unavailable."},{status:503,headers});
      const rows=(value:typeof up):MarketMover[]=>value?.status==="ok"&&value.session===data.session?value.rows.filter(r=>r.change!==null&&r.regularClose!==null).map(r=>({symbol:r.symbol,name:r.name,exchange:"",price:r.price,change:r.price-r.regularClose!,percentChange:r.change!,volume:r.volume,turnover:r.dollarVolume,splitAdjusted:false,observationAt:r.lastBar})):[];
      const result:MarketMoversResult={status:"ok",scope:"after-hours-snapshot",source:"Precomputed delayed SIP after-hours listings",feed:"SIP",session:"after-hours",sessionDate:data.session,lastUpdated:data.asOf,checkedAt:data.retrievedAt,coverage:{activeUsEquityAssets:data.total,eligibleCommonStocks:0,returnedSnapshots:data.symbolsWithTrades,freshTrades:0,staleOrInvalid:0,missingSnapshots:0,excludedAssets:0,splitAdjustedStocks:0,corporateActionsVerified:false},gainers:rows(up),losers:rows(down),reason:null};
      return Response.json(result,{headers});
    }
    const result = await (extended ? getExtendedMovers() : getAlpacaMarketMovers());
    return Response.json(windowView ? await withMoverWindows(result).catch(() => result) : result, { status: result.status === "ok" ? 200 : 503, headers });
  } catch {
    return Response.json({ status: "unavailable", reason: "Live market-movers data is temporarily unavailable." }, { status: 503, headers });
  }
}
