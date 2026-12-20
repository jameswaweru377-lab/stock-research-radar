import {cachedSymbolNews,loadCompanyNews} from "../../../../lib/studio/company-news.server";
import { readListingSymbols } from "../../../../lib/market/listing-snapshot.server";
import { accessCookie,ownerFor,privateEnabled } from "../../../../lib/private-session";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
export async function GET(request:Request){
 const url=new URL(request.url),symbol=url.searchParams.get("symbol")??"",site=request.headers.get("sec-fetch-site");
 if(!privateEnabled()||(site&&site!=="same-origin"&&site!=="none"))return Response.json({status:"unavailable",items:[]},{status:403,headers});
 const origin=request.headers.get("origin");
 if(origin!==null&&origin!==url.origin)return Response.json({status:"unavailable",items:[]},{status:403,headers});
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
 try{
 if(!token||!await ownerFor(token))return Response.json({status:"unavailable",items:[]},{status:401,headers});
 const combined=url.searchParams.get("include")==="finnhub";
 if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)||url.searchParams.getAll("symbol").length!==1||[...url.searchParams].length!==(combined?2:1))return Response.json({status:"unavailable",items:[]},{status:400,headers});
 if(combined){
  const listing=await readListingSymbols([symbol]);
  if(!listing)return Response.json({status:"unavailable",items:[]},{status:503,headers});
  const company=listing.rows.find(row=>row.symbol===symbol);
  if(!company)return Response.json({status:"unavailable",items:[]},{status:404,headers});
  return Response.json(await loadCompanyNews(symbol,company.name),{headers});
 }
 const result=await cachedSymbolNews(symbol);
 if(result.status!=="ok")return Response.json({status:"unavailable",items:[]},{status:503,headers});
 return Response.json({...result,items:result.items.filter(item=>item.symbols.includes(symbol)).slice(0,12)},{headers});
 }catch{return Response.json({status:"unavailable",items:[]},{status:503,headers});}
}
