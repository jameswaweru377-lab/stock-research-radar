import {accessCookie,ownerFor} from "../../../../lib/private-session";
import {validCryptoPair} from "../../../../lib/market/crypto-market";
import {riskObservation,type RiskBar} from "../../../../lib/market/confirmed-risk";
import {fetchWithoutRedirect} from "../../../../lib/fetch-without-redirect";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
export async function GET(request:Request){
 const url=new URL(request.url),symbol=url.searchParams.get("symbol")??"";
 if(!validCryptoPair(symbol))return Response.json({status:"unavailable"},{status:400,headers});
 const token=request.headers.get("cookie")?.split(";").map(v=>v.trim()).find(v=>v.startsWith(accessCookie+"="))?.slice(accessCookie.length+1);
 try{
  if(!await ownerFor(token))return Response.json({status:"unavailable"},{status:401,headers});
  const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
  if(!key||!secret)throw Error();
  const now=Date.now(),open=Math.floor(now/86400000)*86400000,end=Math.floor(now/60000)*60000;
  const endpoint=new URL("https://data.alpaca.markets/v1beta3/crypto/us/bars");
  endpoint.search=new URLSearchParams({symbols:symbol,timeframe:"1Min",start:new Date(open).toISOString(),end:new Date(end-1).toISOString(),limit:"1500"}).toString();
  const res=await fetchWithoutRedirect(endpoint,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret},signal:AbortSignal.timeout(10000),cache:"no-store"});
  if(!res.ok)throw Error();
  const data=await res.json() as {bars?:Record<string,RiskBar[]>;next_page_token?:string};
  const rows=data.bars?.[symbol]??[];
  const observation=riskObservation(rows,open,now,!data.next_page_token);
  return Response.json({status:"ok",...observation,flags:{...observation.flags,C:null}}, {headers});
 }catch{return Response.json({status:"unavailable"},{status:503,headers});}
}
