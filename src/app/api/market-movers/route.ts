import { accessCookie, ownerFor, privateEnabled } from "../../../lib/private-session";
import {readListingMovers} from "../../../lib/market/listing-snapshot.server";
import {marketSessionState} from "../../../lib/studio/market-session";
import {isPhase} from "../../../lib/market/extended-listings";
import {readExtendedPage} from "../../../lib/market/extended-listings.server";
import {type MarketMoversResult,type MarketMover} from "../../../lib/market/alpaca-movers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store, max-age=0", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  const fail = (status: number) => Response.json({ status: "unavailable", reason: status === 401 ? "Sign in to view private market movers." : "Market movers request is not authorized." }, { status, headers });
  const afterHours=url.searchParams.get("session")==="after-hours";
  const extended = url.searchParams.get("session") === "extended";
  const allowedQuery = ["", "?session=extended", "?view=windows", "?session=extended&view=windows","?session=after-hours"];
  if (!allowedQuery.includes(url.search) || !privateEnabled() || (site !== null && site !== "same-origin" && site !== "none") || (origin && origin !== url.origin)) return fail(403);
  try {
    const token = request.headers.get("cookie")?.split(";").map(value => value.trim()).find(value => value.startsWith(accessCookie + "="))?.slice(accessCookie.length + 1);
    if (!await ownerFor(token)) return fail(401);
    const live=marketSessionState(new Date());
    if(afterHours||extended){
      const phase=afterHours?"after-hours":isPhase(live)?live:"after-hours";
      const [up,down]=await Promise.all([readExtendedPage(phase,{quick:"gainers",thin:"1"}),readExtendedPage(phase,{quick:"losers",thin:"1"})]);
      const data=up?.status==="ok"?up:down?.status==="ok"?down:null;
      if(!data)return Response.json({status:"unavailable",scope:afterHours?"after-hours-snapshot":"extended-candidates",reason:"After-hours snapshot unavailable."},{status:503,headers});
      const rows=(value:typeof up):MarketMover[]=>value?.status==="ok"&&value.session===data.session&&value.asOf===data.asOf?value.rows.filter(r=>r.change!==null&&r.regularClose!==null).map(r=>({symbol:r.symbol,name:r.name,exchange:"",price:r.price,change:r.price-r.regularClose!,percentChange:r.change!,volume:r.volume,turnover:r.dollarVolume,facts:r.facts,splitAdjusted:false,observationAt:r.lastBar})):[];
      const result:MarketMoversResult={status:"ok",scope:afterHours?"after-hours-snapshot":"extended-candidates",source:"Saved session listings",marketContext:data.marketContext,feed:"SIP",session:phase,sessionDate:data.session,lastUpdated:data.asOf,checkedAt:data.retrievedAt,coverage:{activeUsEquityAssets:data.total,eligibleCommonStocks:0,returnedSnapshots:data.symbolsWithTrades,freshTrades:0,staleOrInvalid:0,missingSnapshots:0,excludedAssets:0,splitAdjustedStocks:0,corporateActionsVerified:false},gainers:rows(up),losers:rows(down),reason:null};
      return Response.json(result,{headers});
    }
    const [up,down]=await Promise.all([readListingMovers("gainers"),readListingMovers("losers")]);
    const snapshot=up??down;
    if(!snapshot)return Response.json({status:"unavailable",reason:"Saved regular-session listings unavailable."},{status:503,headers});
    const rows=(data:typeof up):MarketMover[]=>data?.session===snapshot.session&&data.generatedAt===snapshot.generatedAt?data.rows.filter(r=>r.session?.change!=null&&r.session.change>-100).map(r=>({symbol:r.symbol,name:r.name,exchange:r.exchange,price:r.session!.close,change:r.session!.close-r.session!.close/(1+r.session!.change!/100),percentChange:r.session!.change!,volume:r.session!.volume,turnover:r.facts?.dollarVolume.value??null,facts:r.facts,splitAdjusted:true})): [];
    const result:MarketMoversResult={status:"ok",source:"Saved session listings",marketContext:snapshot.marketContext,feed:"SIP",session:"last-completed",sessionDate:snapshot.session,lastUpdated:snapshot.generatedAt,checkedAt:snapshot.generatedAt,coverage:{activeUsEquityAssets:snapshot.total,eligibleCommonStocks:0,returnedSnapshots:snapshot.covered,freshTrades:0,staleOrInvalid:0,missingSnapshots:snapshot.total-snapshot.covered,excludedAssets:0,splitAdjustedStocks:snapshot.covered,corporateActionsVerified:false},gainers:rows(up),losers:rows(down),reason:null};
    return Response.json(result,{headers});
  } catch {
    return Response.json({ status: "unavailable", reason: "Live market-movers data is temporarily unavailable." }, { status: 503, headers });
  }
}
