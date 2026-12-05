import { accessCookie, ownerFor, privateEnabled } from "@/lib/private-session";
import { validCryptoPair } from "../../../../lib/market/crypto-market";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"}});
const enc=new TextEncoder();
const b64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return json({reason:"Stream ticket access is not authorized."},403);
 const symbol=(url.searchParams.get("symbol")??"").toUpperCase();
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)&&!validCryptoPair(symbol))return json({reason:"Invalid market symbol."},400);
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
 if(!token||!await ownerFor(token))return json({reason:"Sign in to view the live chart."},401);
 const secret=process.env.MARKET_STREAM_SIGNING_SECRET||process.env.ALPACA_API_SECRET;
 if(!secret)return json({reason:"Shared market-stream signing key is not configured."},503);
 const payload=b64(enc.encode(JSON.stringify({sub:"radar-authenticated-user",symbol,exp:Date.now()+90_000})));
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const signature=new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(payload)));
 const ticket=payload+"."+b64(signature);
 let workerUrl:URL;
 try{
  workerUrl=new URL(process.env.MARKET_STREAM_WORKER_URL??"https://radar-market-stream.jameswaweru377.workers.dev/connect");
  if(workerUrl.protocol==="https:")workerUrl.protocol="wss:";
  else if(workerUrl.protocol==="http:")workerUrl.protocol="ws:";
  if(workerUrl.protocol!=="wss:")return json({reason:"The shared market-stream Worker must use a secure wss:// endpoint."},503);
  workerUrl.pathname="/connect";workerUrl.search="";workerUrl.hash="";
 }catch{return json({reason:"MARKET_STREAM_WORKER_URL is invalid."},503);}
 const validationUrl=new URL(workerUrl);
 validationUrl.protocol="https:";
 validationUrl.pathname="/validate-ticket";
 let validationResponse:Response;
 try{
  validationResponse=await fetch(validationUrl,{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({ticket}),cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(5000)});
 }catch{
  return json({reason:"Could not reach the shared market-stream Worker to validate the ticket. Check MARKET_STREAM_WORKER_URL and the Worker deployment."},503);
 }
 if(validationResponse.status===401)return json({reason:"The shared market-stream Worker rejected the signed ticket. The app and Worker MARKET_STREAM_SIGNING_SECRET values must match."},503);
 if([404,405,426].includes(validationResponse.status))return json({reason:"The shared market-stream Worker is missing its ticket-validation endpoint. Its latest deployment has not completed."},503);
 if(!validationResponse.ok)return json({reason:"The shared market-stream Worker ticket check failed (HTTP "+validationResponse.status+")."},503);
 let validation:{ok?:boolean;symbol?:string};
 try{validation=await validationResponse.json() as {ok?:boolean;symbol?:string};}
 catch{return json({reason:"The shared market-stream Worker returned an unreadable ticket validation response."},503);}
 if(!validation.ok||validation.symbol!==symbol)return json({reason:"The shared market-stream Worker returned an invalid ticket validation result."},503);
 return json({ticket,url:workerUrl.toString()});
}
