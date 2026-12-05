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
 const secret=process.env.ALPACA_API_SECRET;
 if(!secret)return json({reason:"Shared market-stream signing key is not configured."},503);
 const payload=b64(enc.encode(JSON.stringify({sub:"radar-authenticated-user",symbol,exp:Date.now()+90_000})));
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const signature=new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(payload)));
 const workerUrl=(process.env.MARKET_STREAM_WORKER_URL??"https://radar-market-stream.jameswaweru377.workers.dev/connect").replace(/^https:/,"wss:").replace(/^http:/,"ws:");
 return json({ticket:payload+"."+b64(signature),url:workerUrl});
}
