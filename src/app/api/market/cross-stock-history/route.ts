import {marketApiFailure} from "../../../../lib/market/api-error";
import {fetchWithoutRedirect} from "../../../../lib/fetch-without-redirect";
import {accessCookie,ownerFor,privateEnabled} from "@/lib/private-session";
import {parseBars,type ChartBar} from "../../../../lib/market/chart-intervals";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const unavailable=(reason:string,status=503)=>Response.json({status:"unavailable",reason},{status,headers});
export async function POST(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return unavailable("Cross-stock research access is not authorized.",403);
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
 try{
  if(!token||!await ownerFor(token))return unavailable("Sign in with the research owner account to run cross-stock validation.",401);
  const length=Number(request.headers.get("content-length")??0);if(length>5000)return unavailable("The symbol request is too large.",413);
  const body=await request.json() as {symbols?:unknown;years?:unknown};
  const years=body.years===10?10:5;
  if(!Array.isArray(body.symbols)||body.symbols.length<2||body.symbols.length>25)return unavailable("Provide between 2 and 25 ticker symbols.",400);
  const symbols=[...new Set(body.symbols.map(value=>typeof value==="string"?value.trim().toUpperCase():""))];
  if(symbols.length<2||symbols.some(symbol=>!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)))return unavailable("Use 2 to 25 unique, valid US ticker symbols.",400);
  const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
  if(!key||!secret)return unavailable("Alpaca market data is not configured.");
  const asOf=new Date().toISOString();const start=new Date(asOf);start.setUTCFullYear(start.getUTCFullYear()-years);
  const providerSymbols=[...new Set([...symbols,"SPY"])];
  const barsBySymbol:Record<string,ChartBar[]>={};for(const symbol of providerSymbols)barsBySymbol[symbol]=[];
  let pageToken:string|undefined,requests=0;
  do{
   const endpoint=new URL("https://data.alpaca.markets/v2/stocks/bars");
   endpoint.searchParams.set("symbols",providerSymbols.join(","));
   endpoint.searchParams.set("timeframe","1Day");
   endpoint.searchParams.set("start",start.toISOString());
   endpoint.searchParams.set("end",asOf);
   endpoint.searchParams.set("limit","10000");
   endpoint.searchParams.set("feed","iex");
   endpoint.searchParams.set("adjustment","split");
   endpoint.searchParams.set("sort","asc");
   if(pageToken)endpoint.searchParams.set("page_token",pageToken);
   const response=await fetchWithoutRedirect(endpoint,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(20000),cache:"no-store"});
   if(!response.ok)return unavailable(response.status===429?"Alpaca rate limit reached. Try again later.":"Alpaca historical daily bars are temporarily unavailable.");
   const payload=await response.json() as {bars?:Record<string,unknown>;next_page_token?:unknown};
   if(!payload.bars||typeof payload.bars!=="object")return unavailable("Alpaca returned an unexpected multi-symbol bars response.");
   for(const symbol of providerSymbols){const parsed=parseBars(payload.bars[symbol]);barsBySymbol[symbol].push(...parsed);}
   pageToken=typeof payload.next_page_token==="string"&&payload.next_page_token?payload.next_page_token:undefined;
   requests++;
  }while(pageToken&&requests<(years===10?10:4));
  for(const symbol of providerSymbols){const unique=new Map<string,ChartBar>();for(const bar of barsBySymbol[symbol]){const old=unique.get(bar.timestamp);if(old&&JSON.stringify(old)!==JSON.stringify(bar))return unavailable("Conflicting daily bars.");unique.set(bar.timestamp,bar);}barsBySymbol[symbol]=[...unique.values()].sort((a,b)=>a.timestamp.localeCompare(b.timestamp));}
  if(pageToken)return unavailable("Provider response truncated. Reduce the symbol set for a complete comparison.");
  const bounded=false;
  const marketProxy=barsBySymbol.SPY;
  if(!symbols.includes("SPY"))delete barsBySymbol.SPY;
  return Response.json({status:"ok",source:"Alpaca IEX",timeframe:"1Day",adjustment:"split",symbols,barsBySymbol,marketProxy,asOf,bounded,pagesFetched:requests,historyYears:years},{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("CROSS_STOCK_HISTORY_UNAVAILABLE",error)},{status:503,headers});}
}
