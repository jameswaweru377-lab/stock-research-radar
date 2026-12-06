import { accessCookie, ownerFor, privateEnabled } from "../../../../lib/private-session";
import { GET as savedMovers } from "../../market-movers/route";
import {marketSessionState} from "../../../../lib/studio/market-session";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=20;
const headers={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","X-Content-Type-Options":"nosniff"};
const failure=(status:number,reason:string)=>Response.json({status:"unavailable",rows:[],reason,refreshAfterSeconds:30},{status,headers});
export async function GET(request:Request){
  const url=new URL(request.url),origin=request.headers.get("origin"),site=request.headers.get("sec-fetch-site");
  if(url.search||!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return failure(403,"Paper Momentum Radar request is not authorized.");
  try{
    const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
    const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
    if(!token||!await ownerFor(token))return failure(401,"Sign in to view the private paper monitor.");
    const phase=marketSessionState(new Date());
    const savedUrl=new URL("/api/market-movers",url);
    if(["pre-market","after-hours","overnight"].includes(phase))savedUrl.search="?session=extended";
    const saved=await savedMovers(new Request(savedUrl,{headers:request.headers}));
    if(!saved.ok)return failure(503,"Saved session rankings unavailable.");
    const data=await saved.json();
    return Response.json({status:"closed",feed:data.feed,mode:"saved-listings",ruleVersion:"research-paused",checkedAt:data.checkedAt,sessionDate:data.sessionDate,marketState:phase,rankingAsOf:data.lastUpdated,rows:data.gainers.map((m:{symbol:string;name:string;percentChange:number;price:number;facts:unknown},i:number)=>({symbol:m.symbol,name:m.name,rank:i+1,dailyChangePct:m.percentChange,rankPrice:m.price,sessionDate:data.sessionDate,trade:null,quote:null,features:null,facts:m.facts,reason:"Saved session observations; paper signals paused."})),coverage:null,refreshAfterSeconds:900,reason:"Saved session observations; paper signals paused."},{headers});
  }catch{return failure(503,"The paper momentum data source is temporarily unavailable.");}
}
