import {marketApiFailure} from "../../../../lib/market/api-error";
import {fetchWithoutRedirect} from "../../../../lib/fetch-without-redirect";
import {accessCookie,ownerFor,privateEnabled} from "../../../../lib/private-session";
import {validCryptoPair} from "../../../../lib/market/crypto-market";
import {parseBars,type ChartBar} from "../../../../lib/market/chart-intervals";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const unavailable=(reason:string,status=503)=>Response.json({status:"unavailable",reason},{status,headers});
export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return unavailable("Crypto history access is not authorized.",403);
 const symbol=url.searchParams.get("symbol")??"BTC/USD";
 if(!validCryptoPair(symbol))return unavailable("Unsupported crypto pair.",400);
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
 try{
  if(!token||!await ownerFor(token))return unavailable("Sign in to load crypto validation history.",401);
  const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
  if(!key||!secret)return unavailable("Alpaca market data is not configured.");
  const end=Math.floor(Date.now()/60_000)*60_000-1,start=end-5*24*60*60_000;
  let pageToken:string|undefined,requests=0;const bars:ChartBar[]=[];
  do{
   const endpoint=new URL("https://data.alpaca.markets/v1beta3/crypto/us/bars");
   endpoint.searchParams.set("symbols",symbol);
   endpoint.searchParams.set("timeframe","1Min");
   endpoint.searchParams.set("start",new Date(start).toISOString());
   endpoint.searchParams.set("end",new Date(end).toISOString());
   endpoint.searchParams.set("limit","10000");
   endpoint.searchParams.set("sort","asc");
   if(pageToken)endpoint.searchParams.set("page_token",pageToken);
   const response=await fetchWithoutRedirect(endpoint,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(20000),cache:"no-store"});
   if(!response.ok)return unavailable(response.status===429?"Alpaca rate limit reached. Try again later.":"Alpaca historical crypto bars are temporarily unavailable.",response.status===429?429:503);
   const payload=await response.json() as {bars?:Record<string,unknown>;next_page_token?:unknown};
   bars.push(...parseBars(payload.bars?.[symbol]));
   pageToken=typeof payload.next_page_token==="string"&&payload.next_page_token?payload.next_page_token:undefined;
   requests++;
  }while(pageToken&&requests<3);
  const unique=new Map<string,ChartBar>();for(const bar of bars)unique.set(bar.timestamp,bar);
  const history=[...unique.values()].sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
  return Response.json({status:"ok",symbol,timeframe:"1Min",source:"Alpaca US crypto",history,asOf:new Date().toISOString(),bounded:Boolean(pageToken),pagesFetched:requests,requestedDays:5},{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("CRYPTO_HISTORY_UNAVAILABLE",error)},{status:503,headers});}
}
