const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const cryptoSymbol=s=>["BTC/USD","ETH/USD","SOL/USD","AVAX/USD"].includes(s);
const validSymbol=s=>typeof s==="string"&&(/^[A-Z][A-Z0-9.-]{0,14}$/.test(s)||cryptoSymbol(s));
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
async function verifyTicket(ticket,secret){
 try{const [payload,signature,...extra]=ticket.split(".");if(!payload||!signature||extra.length)return null;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  if(!await crypto.subtle.verify("HMAC",key,unb64(signature),new TextEncoder().encode(payload)))return null;
  const data=JSON.parse(new TextDecoder().decode(unb64(payload)));
  if(!validSymbol(data.symbol)||typeof data.sub!=="string"||!Number.isFinite(data.exp)||data.exp<Date.now()||data.exp>Date.now()+120_000)return null;
  return data;
 }catch{return null;}
}
const worker = {async fetch(request,env){
 const url=new URL(request.url);
 const signingSecret=env.MARKET_STREAM_SIGNING_SECRET||env.ALPACA_API_SECRET;
 if(url.pathname==="/health")return json({status:"ok",service:"shared-market-stream",feed:"Alpaca IEX",cryptoFeed:"Alpaca US crypto"});
 if(url.pathname==="/validate-ticket"){
  if(request.method!=="POST")return json({ok:false,reason:"POST required."},405);
  if(!signingSecret)return json({ok:false,reason:"Market stream signing key is not configured."},503);
  let body;try{body=await request.json();}catch{return json({ok:false,reason:"Invalid ticket validation request."},400);}
  const ticket=typeof body?.ticket==="string"?await verifyTicket(body.ticket,signingSecret):null;
  if(!ticket)return json({ok:false,reason:"Stream ticket is invalid or expired."},401);
  return json({ok:true,symbol:ticket.symbol,expiresAt:ticket.exp});
 }
 if(url.pathname!=="/connect"||request.headers.get("Upgrade")?.toLowerCase()!=="websocket")return json({error:"WebSocket upgrade required."},426);
 if(!env.ALPACA_API_KEY||!env.ALPACA_API_SECRET||!env.MARKET_HUB)return json({error:"Market stream service is not configured."},503);
 const ticket=await verifyTicket(url.searchParams.get("ticket")??"",signingSecret);
 if(!ticket)return json({error:"Stream ticket is invalid or expired."},401);
 const id=env.MARKET_HUB.idFromName(cryptoSymbol(ticket.symbol)?"alpaca-crypto-us-global":"alpaca-iex-global"),internal=new URL("https://market-hub.internal/connect");
 internal.searchParams.set("symbol",ticket.symbol);
 return env.MARKET_HUB.get(id).fetch(new Request(internal.toString(),request));
}};
export default worker;
export class MarketHub {
 constructor(ctx,env){this.ctx=ctx;this.env=env;this.upstream=null;this.authenticated=false;this.subscribed=new Set();this.retryTimer=null;this.retryAttempt=0;this.stageTimer=null;this.blocked=false;this.limitAttempt=0;this.retryNotBefore=0;this.policyError=null;this.lastEventAt=0;this.watchdog=null;this.connections=0;this.generation=crypto.randomUUID();}
 activeSymbols(exclude){return [...new Set(this.ctx.getWebSockets().filter(ws=>ws!==exclude).map(ws=>ws.deserializeAttachment()?.symbol).filter(validSymbol))];}
 get feed(){return this.activeSymbols().some(cryptoSymbol)?"Alpaca US crypto":"Alpaca IEX";}
 clients(symbol){return this.ctx.getWebSockets().filter(ws=>ws.deserializeAttachment()?.symbol===symbol);}
 send(ws,message){try{ws.send(JSON.stringify(message));}catch{try{ws.close(1011,"send failed");}catch{}}}
 broadcast(symbol,message){for(const ws of this.clients(symbol))this.send(ws,message);}
 fetch(request){
  if(request.headers.get("Upgrade")?.toLowerCase()!=="websocket")return json({error:"WebSocket upgrade required."},426);
  const symbol=new URL(request.url).searchParams.get("symbol");if(!validSymbol(symbol))return json({error:"Invalid symbol."},400);
  const pair=new WebSocketPair(),client=pair[0],server=pair[1];this.ctx.acceptWebSocket(server);server.serializeAttachment({symbol,connectedAt:Date.now()});
  this.send(server,{type:"connecting",symbol});if(this.policyError)this.send(server,{type:"stream-error",...this.policyError});this.ensureUpstream();
  if(this.authenticated&&this.subscribed.has(symbol))this.send(server,{type:"ready",symbol,feed:this.feed,upstreamGeneration:this.generation,upstreamConnections:this.connections});
  else if(this.authenticated)this.subscribe([symbol]);
  return new Response(null,{status:101,webSocket:client});
 }
 webSocketMessage(ws,message){try{const data=JSON.parse(String(message));if(data?.type==="ping")this.send(ws,{type:"pong",at:Date.now()});}catch{}}
 webSocketClose(ws){const symbol=ws.deserializeAttachment()?.symbol;try{ws.close();}catch{}
  const remaining=this.activeSymbols(ws);
  if(validSymbol(symbol)&&!remaining.includes(symbol)&&this.authenticated){this.upstream?.send(JSON.stringify({action:"unsubscribe",trades:[symbol],quotes:[symbol],bars:[symbol]}));this.subscribed.delete(symbol);}
  if(remaining.length===0)this.shutdown();
 }
 webSocketError(ws){try{ws.close(1011,"client socket error");}catch{}}
 subscribe(symbols){const add=symbols.filter(s=>validSymbol(s)&&!this.subscribed.has(s));if(!add.length||!this.upstream||this.upstream.readyState!==1)return;
  this.upstream.send(JSON.stringify({action:"subscribe",trades:add,quotes:add,bars:add}));for(const symbol of add)this.subscribed.add(symbol);}
 ensureUpstream(){
  if(this.blocked||this.activeSymbols().length===0)return;
  if(this.upstream||this.retryTimer)return;
  if(this.retryNotBefore>Date.now()){this.retryTimer=setTimeout(()=>{this.retryTimer=null;this.ensureUpstream();},this.retryNotBefore-Date.now());return;}
  let socket;try{socket=new WebSocket(this.feed==="Alpaca US crypto"?"wss://stream.data.alpaca.markets/v1beta3/crypto/us":"wss://stream.data.alpaca.markets/v2/iex");}catch{this.scheduleReconnect("Could not open Alpaca market WebSocket.");return;}
  this.upstream=socket;this.connections++;console.info(JSON.stringify({event:"upstream-open-attempt",feed:this.feed,generation:this.generation,connections:this.connections}));this.lastEventAt=Date.now();this.authenticated=false;this.subscribed.clear();
  this.stageTimer=setTimeout(()=>{this.broadcastAll("Alpaca market stream timed out during connection or authentication.");try{socket.close();}catch{}},12_000);
  socket.addEventListener("message",event=>{
   if(this.upstream!==socket)return;
   let messages;try{messages=JSON.parse(String(event.data));}catch{return;}if(!Array.isArray(messages))return;
   for(const msg of messages){
    if(msg?.T==="success"&&msg.msg==="connected"){socket.send(JSON.stringify({action:"auth",key:this.env.ALPACA_API_KEY,secret:this.env.ALPACA_API_SECRET}));continue;}
    if(msg?.T==="success"&&msg.msg==="authenticated"){this.authenticated=true;if(this.stageTimer)clearTimeout(this.stageTimer);this.stageTimer=null;this.subscribe(this.activeSymbols());continue;}
    if(msg?.T==="error"){const code=Number(msg.code);const fatal=[401,402,409].includes(code);const limited=code===406;const reason=fatal?"Stream authentication failed: check keys":limited?"Alpaca connection limit: another connection is using these keys":"Alpaca stream error "+(msg.code??"")+": "+(msg.msg??"request rejected");
     if(fatal||limited){this.blocked=fatal;const retryAfterMs=limited?[60000,120000,300000][Math.min(this.limitAttempt++,2)]:null;this.retryNotBefore=limited?Date.now()+retryAfterMs:0;this.policyError={reason,source:"alpaca",code,message:msg.msg,terminal:fatal,retryAfterMs};this.broadcastAll(reason,this.policyError);}else this.broadcastAll(reason,{source:"alpaca",code,message:msg.msg});
     try{socket.close();}catch{}break;}
    if(msg?.T==="subscription"){const trades=Array.isArray(msg.trades)?msg.trades:[],quotes=Array.isArray(msg.quotes)?msg.quotes:[],bars=Array.isArray(msg.bars)?msg.bars:[];
     for(const symbol of this.activeSymbols()){if(trades.includes(symbol)&&quotes.includes(symbol)&&bars.includes(symbol))this.broadcast(symbol,{type:"ready",symbol,feed:this.feed,upstreamGeneration:this.generation,upstreamConnections:this.connections});
      else if(trades.includes(symbol)||quotes.includes(symbol))this.broadcast(symbol,{type:"stream-error",reason:"Alpaca acknowledged an incomplete subscription for "+symbol+"."});}continue;}
    if(["t","q","b"].includes(msg?.T)){this.lastEventAt=Date.now();this.retryAttempt=0;this.limitAttempt=0;this.retryNotBefore=0;this.policyError=null;}
    if(msg?.T==="b"&&validSymbol(msg.S)&&typeof msg.t==="string"&&[msg.o,msg.h,msg.l,msg.c,msg.v].every(Number.isFinite))this.broadcast(msg.S,{type:"bar",data:{t:msg.t,o:msg.o,h:msg.h,l:msg.l,c:msg.c,v:msg.v,vw:msg.vw,tradeCount:msg.n}});
    if(msg?.T==="t"&&validSymbol(msg.S)&&typeof msg.t==="string"&&Number.isFinite(msg.p)&&msg.p>0&&Number.isFinite(msg.s)&&msg.s>0)this.broadcast(msg.S,{type:"trade",data:{t:msg.t,p:msg.p,s:msg.s}});
    if(msg?.T==="q"&&validSymbol(msg.S)&&typeof msg.t==="string"&&Number.isFinite(msg.bp)&&Number.isFinite(msg.ap)&&msg.bp>0&&msg.ap>=msg.bp)this.broadcast(msg.S,{type:"quote",data:{t:msg.t,bp:msg.bp,ap:msg.ap}});
   }
  });
  socket.addEventListener("close",event=>{if(this.upstream!==socket)return;this.upstream=null;this.authenticated=false;this.subscribed.clear();if(this.stageTimer)clearTimeout(this.stageTimer);this.stageTimer=null;
   this.clearWatchdog();this.scheduleReconnect("Alpaca market stream connection closed ("+event.code+(event.reason?": "+event.reason:"")+").",{source:"upstream-close",code:event.code,message:event.reason||"No close reason",wasClean:event.wasClean});});
  socket.addEventListener("error",event=>{if(this.upstream!==socket)return;this.broadcastAll("Alpaca market WebSocket transport error.",{source:"upstream-error",code:null,message:event.message||"No transport error detail"});try{socket.close();}catch{}});
  this.watchdog=setInterval(()=>{if(this.upstream===socket&&this.feed==="Alpaca US crypto"&&Date.now()-this.lastEventAt>=15000){this.broadcastAll("Upstream feed stale",{source:"watchdog",code:null,message:"No data for 15 seconds"});try{socket.close(4000,"upstream stale");}catch{}}},1000);
 }
 clearWatchdog(){if(this.watchdog)clearInterval(this.watchdog);this.watchdog=null;}
 broadcastAll(reason,details={}){console.warn(JSON.stringify({event:"market-stream-error",feed:this.feed,reason,...details}));for(const symbol of this.activeSymbols())this.broadcast(symbol,{type:"stream-error",reason,...details});}
 scheduleReconnect(reason,details={}){this.broadcastAll(reason,details);if(this.retryTimer||this.blocked||this.activeSymbols().length===0)return;
  const delay=Math.max(this.retryNotBefore-Date.now(),[1000,2000,5000,10000,30000][Math.min(this.retryAttempt++,4)]);this.retryTimer=setTimeout(()=>{this.retryTimer=null;this.ensureUpstream();},delay);}
 shutdown(){this.clearWatchdog();this.retryAttempt=0;if(this.retryTimer)clearTimeout(this.retryTimer);this.retryTimer=null;
  if(this.stageTimer)clearTimeout(this.stageTimer);this.stageTimer=null;const socket=this.upstream;this.authenticated=false;this.subscribed.clear();try{socket?.close(1000,"no active chart subscribers");}catch{}}
}
