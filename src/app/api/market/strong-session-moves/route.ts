import { accessCookie, ownerFor, privateEnabled } from "@/lib/private-session";
import { getAlpacaRegularSnapshotBatch } from "@/lib/market/alpaca";
import { readListingSymbols, readStrongMembership } from "@/lib/market/listing-snapshot.server";
import { cachedMapValue } from "@/lib/market/chart-map-cache.server";
import { limitStrongSymbols, strongLiveMoves } from "@/lib/market/strong-live-moves";
import { marketSessionDate, marketSessionOpen } from "@/lib/studio/market-session";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};

export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 const fail=(status:number)=>Response.json({status:"unavailable"},{status,headers});
 if(url.search||!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return fail(403);
 try{
  const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
  if(cookies.length!==1||!await ownerFor(cookies[0].slice(accessCookie.length+1)))return fail(401);
  const now=new Date(),session=marketSessionDate(now);
  if(!session||!marketSessionOpen(now))return Response.json({status:"closed"},{headers});
  // Per-location shared short cache + in-isolate coalescing. The key and value
  // are market-wide public provider observations and contain no account inputs.
  const result=await cachedMapValue(["strong-session-moves-v1",session],60,async()=>{
   const membership=await readStrongMembership();
   if(!membership||!membership.symbols.length||membership.session>=session)return null;
   const candidates=limitStrongSymbols(membership.symbols);
   if(!candidates.length)return null;
   const quotes=await getAlpacaRegularSnapshotBatch(candidates).catch(()=>null);
   if(!quotes)return null;
   const moves=strongLiveMoves(membership.symbols,candidates,quotes,new Date(),membership.session);
   if(moves.session!==session)return null;
   const symbols=[...moves.down,...moves.up].map(r=>r.symbol);
   const names=symbols.length?await readListingSymbols(symbols).catch(()=>null):null;
   const bySymbol=new Map(names?.rows.map(r=>[r.symbol,r.name]));
   for(const row of [...moves.up,...moves.down])row.name=bySymbol.get(row.symbol)?.slice(0,80)||row.symbol;
   return moves;
  });
  return result?Response.json({status:"ok",reading:result},{headers}):fail(503);
 }catch{return fail(503);}
}
