import { unstable_cache } from "next/cache";
import { researchSymbols } from "@/lib/data/seed";
import { getActiveCandidate } from "@/lib/studio/daily-research.server";
import { getNewsEvidence } from "@/lib/studio/news";
import { analystReports } from "@/lib/studio/analyst-insights";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const cached=unstable_cache(async(symbol:string)=>getNewsEvidence([symbol]),["issuer-analyst-news-v1"],{revalidate:300});
export async function GET(request:Request){
 const headers={"Cache-Control":"no-store"};
 const params=new URL(request.url).searchParams;
 const symbol=params.get("symbol")??"";
 if([...params].length!==1||!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol))return Response.json({status:"unavailable",reports:[]},{status:400,headers});
 try{
  if(!researchSymbols.some(s=>s===symbol)&&!await getActiveCandidate(symbol))return Response.json({status:"unavailable",reports:[]},{status:404,headers});
  const news=await cached(symbol);
  const now=new Date();
  if(news.status!=="ok"||!news.retrievedAt||now.getTime()-Date.parse(news.retrievedAt)>15*60_000)return Response.json({status:"unavailable",reports:[]},{status:503,headers});
  return Response.json({status:"ok",reports:analystReports(symbol,news,now).map(({id,headline,source,publishedAt,url})=>({id,headline,source,publishedAt,url}))},{headers});
 }catch{return Response.json({status:"unavailable",reports:[]},{status:503,headers});}
}
