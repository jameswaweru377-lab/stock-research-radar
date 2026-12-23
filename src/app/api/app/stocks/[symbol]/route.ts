import {readListingDetails,readQualityRank} from "@/lib/market/listing-snapshot.server";
import {marketReadOriginAllowed,uniqueRequestCookie} from "@/lib/market/request-guards";
import {accessCookie,ownerFor,privateEnabled} from "@/lib/private-session";

export const dynamic="force-dynamic";
export type AppStock={
 symbol:string;name:string;sector:string|null;marketCap:number|null;marketCapAsOf:string|null;session:string|null;
 quality:{asof:string;score:number|null;stocks:number;pe:number|null;revenueGrowth:number|null}|null;
};
const headers={"Cache-Control":"private, no-store"};
const refuse=(status:number,error:string)=>Response.json({error},{status,headers});
/** Saved listing and quality figures for the Android app's stock page, passed through without new calculations. */
export async function GET(request:Request,{params}:{params:Promise<{symbol:string}>}){
 if(!privateEnabled()||!marketReadOriginAllowed(request))return refuse(403,"Not available.");
 try{
  const token=uniqueRequestCookie(request,accessCookie);
  if(!token||!await ownerFor(token))return refuse(401,"Sign in to continue.");
  let {symbol}=await params;
  if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol))return refuse(400,"Enter a valid stock symbol.");
  const read=(value:string)=>Promise.all([readListingDetails(value),readQualityRank(value)]);
  let [listing,rank]=await read(symbol);
  // BRK-B is the same share class as BRK.B, which is how the listings spell it.
  if(listing&&!listing.rows.some(item=>item.symbol===symbol)&&/^[A-Z]+-[A-Z]$/.test(symbol)){
   symbol=symbol.replace("-",".");[listing,rank]=await read(symbol);
  }
  if(!listing)return refuse(503,"Stock details are temporarily unavailable.");
  const row=listing.rows.find(item=>item.symbol===symbol);
  if(!row)return refuse(404,"This stock is not in Radar's list.");
  const stock:AppStock={symbol,name:row.name,sector:row.sector??null,marketCap:row.marketCap??null,marketCapAsOf:row.marketCapAsOf??null,session:listing.session,
   quality:rank&&{asof:rank.asof,score:rank.row?.score??null,stocks:rank.stocks,pe:rank.row?.raw?.pe??null,revenueGrowth:rank.row?.raw?.revenue_growth??null}};
  return Response.json(stock,{headers});
 }catch{return refuse(503,"Stock details are temporarily unavailable.");}
}
