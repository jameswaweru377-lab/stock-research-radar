import { unstable_cache } from "next/cache";
import { getNewsEvidence } from "@/lib/studio/news";
import { accessCookie,ownerFor,privateEnabled } from "@/lib/private-session";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
const cached=unstable_cache((symbol:string)=>getNewsEvidence([symbol]),["radar-overview-symbol-news-v1"],{revalidate:300});
export async function GET(request:Request){
 const url=new URL(request.url),symbol=url.searchParams.get("symbol")??"",site=request.headers.get("sec-fetch-site");
 if(!privateEnabled()||(site&&site!=="same-origin"&&site!=="none"))return Response.json({status:"unavailable",items:[]},{status:403,headers});
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
 if(!token||!await ownerFor(token))return Response.json({status:"unavailable",items:[]},{status:401,headers});
 if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)||[...url.searchParams].length!==1)return Response.json({status:"unavailable",items:[]},{status:400,headers});
 try{
 const result=await cached(symbol);
 if(result.status!=="ok")return Response.json({status:"unavailable",items:[]},{status:503,headers});
 return Response.json({...result,items:result.items.filter(item=>item.symbols.includes(symbol)).slice(0,12)},{headers});
 }catch{return Response.json({status:"unavailable",items:[]},{status:503,headers});}
}
