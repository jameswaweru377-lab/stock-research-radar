import { accessCookie, ownerFor, privateEnabled } from "@/lib/private-session";
export const dynamic="force-dynamic"; export const runtime="nodejs"; export const maxDuration=240;
const fail=(reason:string,status=503)=>Response.json({status:"unavailable",reason},{status,headers:{"Cache-Control":"no-store"}});
export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return fail("Live chart access is not authorized.",403);
 const symbol=url.searchParams.get("symbol")??""; if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol))return fail("Invalid stock symbol.",400);
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[]; const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
 if(!token||!await ownerFor(token))return fail("Sign in to view the live chart.",401);
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET; if(!key||!secret)return fail("Alpaca market-data credentials are not configured.");
 const encoder=new TextEncoder(); let socket:WebSocket|undefined,heartbeat:ReturnType<typeof setInterval>|undefined,closed=false,authenticated=false;
 const body=new ReadableStream<Uint8Array>({start(controller){
  const close=()=>{if(closed)return;closed=true;if(heartbeat)clearInterval(heartbeat);try{socket?.close();}catch{}try{controller.close();}catch{}};
  const send=(name:string,data:unknown)=>{if(closed)return;try{controller.enqueue(encoder.encode("event: "+name+"\ndata: "+JSON.stringify(data)+"\n\n"));}catch{close();}};
  request.signal.addEventListener("abort",close,{once:true});
  try{socket=new WebSocket("wss://stream.data.alpaca.markets/v2/iex");}catch{send("stream-error",{reason:"Could not open Alpaca IEX WebSocket."});close();return;}
  socket.onmessage=(event)=>{if(closed)return;let messages:unknown;try{messages=JSON.parse(String(event.data));}catch{return;}if(!Array.isArray(messages))return;for(const raw of messages){if(!raw||typeof raw!=="object")continue;const msg=raw as Record<string,unknown>;
   if(msg.T==="success"&&msg.msg==="connected"){socket?.send(JSON.stringify({action:"auth",key,secret}));continue;}
   if(msg.T==="success"&&msg.msg==="authenticated"){authenticated=true;socket?.send(JSON.stringify({action:"subscribe",trades:[symbol],quotes:[symbol]}));continue;}
   if(msg.T==="error"){send("stream-error",{reason:typeof msg.msg==="string"?msg.msg:"Alpaca rejected the stream."});close();return;}
   if(msg.T==="subscription"&&authenticated){send("ready",{symbol,feed:"IEX",channel:"trades"});continue;}
   if(msg.T==="q"&&msg.S===symbol&&typeof msg.t==="string"&&typeof msg.bp==="number"&&typeof msg.ap==="number")send("quote",{t:msg.t,bp:msg.bp,ap:msg.ap});
   if(msg.T==="t"&&msg.S===symbol&&typeof msg.t==="string"&&typeof msg.p==="number"&&typeof msg.s==="number")send("trade",{t:msg.t,p:msg.p,s:msg.s});
  }};
  socket.onerror=()=>{send("stream-error",{reason:"Alpaca WebSocket connection failed."});close();}; socket.onclose=()=>{if(!closed){send("stream-error",{reason:"Alpaca WebSocket disconnected."});close();}};
  heartbeat=setInterval(()=>{if(!closed)try{controller.enqueue(encoder.encode(": keep-alive\n\n"));}catch{close();}},15000);
 },cancel(){closed=true;if(heartbeat)clearInterval(heartbeat);try{socket?.close();}catch{}}});
 return new Response(body,{headers:{"Content-Type":"text/event-stream; charset=utf-8","Cache-Control":"no-cache, no-transform","Connection":"keep-alive","X-Accel-Buffering":"no"}});
}