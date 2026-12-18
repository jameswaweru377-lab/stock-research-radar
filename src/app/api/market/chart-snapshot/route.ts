import {marketApiFailure} from "../../../../lib/market/api-error";
import { accessCookie, ownerFor, privateEnabled } from "@/lib/private-session";
import { getAlpacaSnapshots } from "@/lib/market/alpaca";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return Response.json({status:"unavailable",reason:"Snapshot access is not authorized."},{status:403,headers});
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
 if(!token||!await ownerFor(token))return Response.json({status:"unavailable",reason:"Sign in to view market snapshots."},{status:401,headers});
 const symbol=(url.searchParams.get("symbol")??"").toUpperCase();
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol))return Response.json({status:"unavailable",reason:"Invalid stock symbol."},{status:400,headers});
 try{
  const snapshots=await getAlpacaSnapshots([symbol]),item=snapshots[symbol];
  if(!item)return Response.json({status:"unavailable",reason:"Alpaca returned no IEX snapshot for "+symbol+"."},{status:404,headers});
  return Response.json({status:"ok",symbol,source:"Alpaca IEX snapshot",retrievedAt:new Date().toISOString(),latestTrade:item.marketEvidence?.latestTrade??null,latestQuote:item.marketEvidence?.latestQuote??null,price:item.price,asOf:item.asOf},{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("CHART_SNAPSHOT_UNAVAILABLE",error)},{status:503,headers});}
}
