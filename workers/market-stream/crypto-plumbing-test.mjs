// Test-only harness. Uses shared Worker tickets; never opens a direct Alpaca socket.
import {createHmac} from "node:crypto";
import {riskObservation} from "../../risk-test-source/src/lib/market/confirmed-risk.ts";
const secret=process.env.MARKET_STREAM_SIGNING_SECRET,endpoint=process.env.MARKET_STREAM_WORKER_URL;
if(!secret||!endpoint)throw Error("Missing stream configuration");
const anchor=Math.ceil(Date.now()/60000)*60000,log=data=>console.log(JSON.stringify({time:new Date().toISOString(),...data}));
const states=["BTC/USD","ETH/USD"].map(symbol=>({symbol,ready:false,quotes:0,trades:0,bars:new Map(),quoteMinutes:new Set(),tradeMinutes:new Set(),errors:[],connections:0,reconnects:0,attempt:0,last:Date.now(),longestGap:0,closed:0,unavailable:0,staleChecks:0,synthetic:0}));
let finished=false;
function error(s,source,code,message){const e={source,code:code??null,message:message||"No detail supplied"};s.errors.push(e);log({event:"error",symbol:s.symbol,...e});}
function connect(s){
 if(finished)return;
 const payload=Buffer.from(JSON.stringify({sub:"github-actions-crypto-plumbing-test",symbol:s.symbol,exp:Date.now()+90000})).toString("base64url");
 const sig=createHmac("sha256",secret).update(payload).digest("base64url");
 const url=new URL(endpoint);url.protocol="wss:";url.searchParams.set("ticket",payload+"."+sig);
 const ws=new WebSocket(url);s.socket=ws;s.ready=false;s.connections++;if(s.connections>1)s.reconnects++;
 const reconnect=()=>{if(finished||s.socket!==ws||s.timer)return;s.ready=false;s.timer=setTimeout(()=>{s.timer=null;connect(s)},[1000,2000,5000,10000,30000][Math.min(s.attempt++,4)]);try{ws.close()}catch{}};
 ws.addEventListener("message",event=>{if(s.socket!==ws)return;let m;try{m=JSON.parse(String(event.data))}catch{return}
  if(m.type==="ready"){s.ready=m.symbol===s.symbol&&m.feed==="Alpaca US crypto";s.upstreamGeneration=m.upstreamGeneration;s.upstreamConnections=m.upstreamConnections;log({event:"ready",symbol:s.symbol,upstreamGeneration:s.upstreamGeneration,upstreamConnections:s.upstreamConnections});return}
  if(m.type==="stream-error"){error(s,m.source??"worker",m.code,m.message??m.reason);return}
  if(!s.ready)return;
  const d=m.data,t=Date.parse(d?.t),age=Date.now()-t;if(!Number.isFinite(age)||age< -5000)return;
  if(m.type==="bar"){if(age>120000||![d.o,d.h,d.l,d.c,d.v].every(Number.isFinite))return;if(t>=anchor)s.bars.set(t,d);}
  else if(m.type==="quote"||m.type==="trade"){if(age>30000)return;const minute=Math.floor(t/60000)*60000;if(m.type==="quote"){s.quotes++;s.quoteMinutes.add(minute)}else{s.trades++;s.tradeMinutes.add(minute)}}
  else return;
  s.longestGap=Math.max(s.longestGap,Date.now()-s.last);s.last=Date.now();s.attempt=0;
 });
 ws.addEventListener("error",event=>{error(s,"client-error",null,event.message);reconnect()});
 ws.addEventListener("close",event=>{if(!finished){error(s,"client-close",event.code,event.reason||"No close reason");reconnect()}});
 s.watchdog&&clearInterval(s.watchdog);
 const started=Date.now();s.watchdog=setInterval(()=>{if(s.socket===ws&&!s.timer&&Date.now()-Math.max(started,s.last)>=15000){error(s,"client-watchdog",null,"Feed stale for 15 seconds");reconnect()}},1000);
}
for(const s of states)connect(s);
log({event:"start",anchor:new Date(anchor).toISOString(),label:"TEST ONLY; provider minute bars; crypto opening volatility not applicable"});
for(let i=1;i<=60;i++){
 const end=anchor+i*60000;await new Promise(r=>setTimeout(r,Math.max(0,end+10000-Date.now())));
 for(const s of states){
  const rows=[...s.bars.values()].filter(b=>Date.parse(b.t)<end),fresh=s.ready&&Date.now()-s.last<15000;
  const result=riskObservation(rows,anchor,end,fresh),stale=riskObservation(rows,anchor,end,false);
  if(stale.flags.B!==null||stale.flags.F!==null)throw Error("Stale feed did not fail closed");
  s.staleChecks++;s.closed=i;s.synthetic=result.syntheticMinutes;if(result.flags.B===null||result.flags.F===null)s.unavailable++;
  const minute=end-60000;log({event:"closed-minute",symbol:s.symbol,minute:i,coveragePct:result.coveragePct,syntheticMinutes:result.syntheticMinutes,B:result.flags.B,F:result.flags.F,fresh,quoteOnly:s.quoteMinutes.has(minute)&&!s.tradeMinutes.has(minute),providerBar:s.bars.has(minute),connections:s.connections,reconnects:s.reconnects,errors:s.errors.length});
 }
}
finished=true;
for(const s of states){clearInterval(s.watchdog);clearTimeout(s.timer);const realBars=[...s.bars.keys()].filter(t=>t>=anchor&&t<anchor+3600000).length;const quoteOnlyMinutes=[...s.quoteMinutes].filter(t=>t>=anchor&&t<anchor+3600000&&!s.tradeMinutes.has(t)).length;log({event:"summary",symbol:s.symbol,quotes:s.quotes,trades:s.trades,realBars,coveragePct:100*realBars/60,quoteOnlyMinutes,syntheticMinutes:s.synthetic,unavailableMinutes:s.unavailable,staleChecks:s.staleChecks,connections:s.connections,reconnects:s.reconnects,upstreamGeneration:s.upstreamGeneration,upstreamConnections:s.upstreamConnections,longestGapMs:Math.max(s.longestGap,Date.now()-s.last),errors:s.errors,restRequests:0,rendering:"not tested"});s.socket.close();if(realBars<48||s.unavailable>=60)process.exitCode=1}
