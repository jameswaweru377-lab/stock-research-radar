import { describe, expect, it, vi } from "vitest";
import worker, {MarketHub} from "./index.js";
async function ticket(symbol){
 const payload=Buffer.from(JSON.stringify({symbol,sub:"owner",exp:Date.now()+60000})).toString("base64url");
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode("secret"),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const signature=Buffer.from(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(payload))).toString("base64url");
 return payload+"."+signature;
}
describe("shared crypto stream",()=>{
 it("separates crypto requests from the equity upstream hub",async()=>{
  const env={ALPACA_API_KEY:"key",ALPACA_API_SECRET:"upstream-secret",MARKET_STREAM_SIGNING_SECRET:"secret",MARKET_HUB:{
   idFromName:name=>name,get:id=>({fetch:request=>Response.json({id,symbol:new URL(request.url).searchParams.get("symbol")})})
  }};
  const response=await worker.fetch(new Request("https://worker.test/connect?ticket="+await ticket("BTC/USD"),{headers:{Upgrade:"websocket"}}),env);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({id:"alpaca-crypto-us-global",symbol:"BTC/USD"});
  const stock=await worker.fetch(new Request("https://worker.test/connect?ticket="+await ticket("AAPL"),{headers:{Upgrade:"websocket"}}),env);
  expect(await stock.json()).toEqual({id:"alpaca-iex-global",symbol:"AAPL"});
 });
 it("rejects arbitrary signed crypto symbols",async()=>{
  const response=await worker.fetch(new Request("https://worker.test/connect?ticket="+await ticket("BAD/USD"),{headers:{Upgrade:"websocket"}}),{ALPACA_API_KEY:"key",ALPACA_API_SECRET:"upstream-secret",MARKET_STREAM_SIGNING_SECRET:"secret",MARKET_HUB:{}});
  expect(response.status).toBe(401);
 });
 it("validates a correctly signed app ticket without opening a WebSocket",async()=>{
  const signed=await ticket("BTC/USD");
  const response=await worker.fetch(new Request("https://worker.test/validate-ticket",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({ticket:signed})}),{ALPACA_API_SECRET:"upstream-secret",MARKET_STREAM_SIGNING_SECRET:"secret"});
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ok:true,symbol:"BTC/USD"});
 });
 it("rejects an app ticket signed with a different secret",async()=>{
  const signed=await ticket("BTC/USD");
  const response=await worker.fetch(new Request("https://worker.test/validate-ticket",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({ticket:signed})}),{ALPACA_API_SECRET:"secret",MARKET_STREAM_SIGNING_SECRET:"different-secret"});
  expect(response.status).toBe(401);
  expect(await response.json()).toMatchObject({ok:false,reason:"Stream ticket is invalid or expired."});
 });
 it("subscribes to the crypto US feed and forwards fractional trades",()=>{
  const sent=[],upstream=[];
  class Socket{
   constructor(url){this.url=url;this.readyState=1;this.handlers={};upstream.push(this);}
   addEventListener(type,handler){this.handlers[type]=handler;}
   send(message){sent.push(JSON.parse(message));}
   close(){}
   message(message){this.handlers.message({data:JSON.stringify([message])});}
  }
  vi.stubGlobal("WebSocket",Socket);
  const client={deserializeAttachment:()=>({symbol:"BTC/USD"}),send:vi.fn()};
  const hub=new MarketHub({getWebSockets:()=>[client]},{ALPACA_API_KEY:"key",ALPACA_API_SECRET:"upstream-secret"});
  try{
   hub.ensureUpstream();
   expect(upstream[0]?.url).toBe("wss://stream.data.alpaca.markets/v1beta3/crypto/us");
   const socket=upstream[0];
   socket.message({T:"success",msg:"connected"});
   expect(sent.at(-1)).toEqual({action:"auth",key:"key",secret:"upstream-secret"});
   socket.message({T:"success",msg:"authenticated"});
   expect(sent.at(-1)).toEqual({action:"subscribe",trades:["BTC/USD"],quotes:["BTC/USD"],bars:["BTC/USD"]});
   socket.message({T:"t",S:"BTC/USD",t:"2026-12-05T03:50:00.123Z",p:100,s:.012});
   expect(JSON.parse(client.send.mock.calls.at(-1)[0])).toEqual({type:"trade",data:{t:"2026-12-05T03:50:00.123Z",p:100,s:.012}});
  }finally{hub.shutdown();vi.unstubAllGlobals();}
 });
 it("reconnects after a drop, resubscribes both clients and preserves error codes",()=>{
  vi.useFakeTimers();const sockets=[],sent=[];
  class Socket{constructor(){this.readyState=1;this.handlers={};sockets.push(this)}addEventListener(t,f){this.handlers[t]=f}send(m){sent.push(JSON.parse(m))}close(){this.readyState=3;this.handlers.close?.({code:1006,reason:"test drop"})}message(m){this.handlers.message({data:JSON.stringify([m])})}}
  vi.stubGlobal("WebSocket",Socket);
  const clients=["BTC/USD","ETH/USD"].map(symbol=>({deserializeAttachment:()=>({symbol}),send:vi.fn()}));
  const hub=new MarketHub({getWebSockets:()=>clients},{ALPACA_API_KEY:"key",ALPACA_API_SECRET:"secret"});
  try{hub.ensureUpstream();hub.ensureUpstream();expect(sockets).toHaveLength(1);sockets[0].message({T:"success",msg:"authenticated"});expect(sent.at(-1).bars).toEqual(["BTC/USD","ETH/USD"]);sockets[0].close();expect(clients[0].send.mock.calls.map(c=>JSON.parse(c[0]))).toContainEqual(expect.objectContaining({code:1006,source:"upstream-close"}));vi.advanceTimersByTime(999);expect(sockets).toHaveLength(1);vi.advanceTimersByTime(1);expect(sockets).toHaveLength(2);sockets[1].message({T:"success",msg:"authenticated"});expect(sent.at(-1).bars).toEqual(["BTC/USD","ETH/USD"]);sockets[1].message({T:"b",S:"BTC/USD",t:"2026-12-06T10:00:00Z",o:100,h:101,l:99,c:100,v:0});expect(JSON.parse(clients[0].send.mock.calls.at(-1)[0])).toMatchObject({type:"bar",data:{v:0}})}
  finally{hub.shutdown();vi.unstubAllGlobals();vi.useRealTimers()}
 });
 it.each([401,402,409])("stops upstream retries on authentication error %s",code=>{
  vi.useFakeTimers();const sockets=[];
  class Socket{constructor(){this.readyState=1;this.handlers={};sockets.push(this)}addEventListener(t,f){this.handlers[t]=f}send(){}close(){this.readyState=3;this.handlers.close?.({code:1006})}message(m){this.handlers.message({data:JSON.stringify([m])})}}
  vi.stubGlobal("WebSocket",Socket);const client={deserializeAttachment:()=>({symbol:"BTC/USD"}),send:vi.fn()};
  const hub=new MarketHub({getWebSockets:()=>[client]},{});
  try{hub.ensureUpstream();sockets[0].message({T:"error",code,msg:"auth failed"});expect(hub.blocked).toBe(true);expect(client.send.mock.calls.map(c=>JSON.parse(c[0]))).toContainEqual(expect.objectContaining({code,message:"auth failed",reason:"Stream authentication failed: check keys",terminal:true}));vi.advanceTimersByTime(600000);hub.shutdown();hub.ensureUpstream();expect(sockets).toHaveLength(1);}finally{hub.shutdown();vi.unstubAllGlobals();vi.useRealTimers();}
 });
 it("backs off 406 at 60, 120, 300 and 300 seconds, even after subscriber churn",()=>{
  vi.useFakeTimers();const sockets=[];
  class Socket{constructor(){this.readyState=1;this.handlers={};sockets.push(this)}addEventListener(t,f){this.handlers[t]=f}send(){}close(){this.readyState=3;this.handlers.close?.({code:1006})}message(m){this.handlers.message({data:JSON.stringify([m])})}}
  vi.stubGlobal("WebSocket",Socket);const client={deserializeAttachment:()=>({symbol:"BTC/USD"}),send:vi.fn()};
  const hub=new MarketHub({getWebSockets:()=>[client]},{});
  try{hub.ensureUpstream();for(const [i,delay] of [60000,120000,300000,300000].entries()){sockets[i].message({T:"error",code:406,msg:"connection limit exceeded"});expect(client.send.mock.calls.map(c=>JSON.parse(c[0]))).toContainEqual(expect.objectContaining({code:406,reason:"Alpaca connection limit: another connection is using these keys",retryAfterMs:delay}));hub.shutdown();hub.ensureUpstream();vi.advanceTimersByTime(delay-1);expect(sockets).toHaveLength(i+1);vi.advanceTimersByTime(1);expect(sockets).toHaveLength(i+2);}}finally{hub.shutdown();vi.unstubAllGlobals();vi.useRealTimers();}
 });

});
