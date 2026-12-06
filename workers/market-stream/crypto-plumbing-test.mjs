// Test only. Never imported by the application. Stock risk evidence does not apply to crypto.
import { createHmac } from "node:crypto";
import { riskObservation } from "../../risk-test-source/src/lib/market/confirmed-risk.ts";
const secret=process.env.MARKET_STREAM_SIGNING_SECRET;
if(!secret) throw Error("Missing stream signing secret");
const endpoint=process.env.MARKET_STREAM_WORKER_URL;
if(!endpoint) throw Error("Missing stream endpoint");
const symbols=["BTC/USD","ETH/USD"],anchor=Math.ceil(Date.now()/60000)*60000;
const log=(data)=>console.log(JSON.stringify({time:new Date().toISOString(),...data}));
const states=symbols.map(symbol=>({symbol,ready:false,quotes:0,trades:0,bars:new Map(),late:0,errors:0,closed:0,staleChecks:0,unavailable:0}));
for(const s of states){
 const payload=Buffer.from(JSON.stringify({sub:"github-actions-crypto-plumbing-test",symbol:s.symbol,exp:Date.now()+90000})).toString("base64url");
 const sig=createHmac("sha256",secret).update(payload).digest("base64url");
 const url=new URL(endpoint);url.protocol="wss:";url.searchParams.set("ticket",payload+"."+sig);
 s.socket=new WebSocket(url);
 s.socket.addEventListener("message",event=>{let m;try{m=JSON.parse(String(event.data))}catch{return}
  if(m.type==="ready"){s.ready=m.symbol===s.symbol&&m.feed==="Alpaca US crypto";return}
  if(m.type==="stream-error"){s.errors++;log({symbol:s.symbol,event:"stream-error"});return}
  if(!s.ready)return;
  const t=Date.parse(m.data?.t),age=Date.now()-t;if(!Number.isFinite(age)||age< -5000||age>30000)return;
  if(m.type==="quote"){s.quotes++;return}
  if(m.type!=="trade"||!Number.isFinite(m.data.p)||m.data.p<=0||!Number.isFinite(m.data.s)||m.data.s<=0)return;
  s.trades++;const minute=Math.floor(t/60000)*60000;if(minute<anchor)return;
  if(minute<anchor+s.closed*60000){s.late++;return}
  const p=m.data.p,v=m.data.s,b=s.bars.get(minute);
  if(b){b.h=Math.max(b.h,p);b.l=Math.min(b.l,p);if(t>=b.last){b.c=p;b.last=t}if(t<b.first){b.o=p;b.first=t}b.v+=v;b.notional+=p*v;b.vw=b.notional/b.v}
  else s.bars.set(minute,{t:new Date(minute).toISOString(),o:p,h:p,l:p,c:p,v,vw:p,notional:p*v,first:t,last:t});
 });
 s.socket.addEventListener("error",()=>s.errors++);
 s.socket.addEventListener("close",()=>s.errors++);
}
log({event:"start",anchor:new Date(anchor).toISOString(),label:"TEST ONLY crypto VWAP anchored at first full UTC minute; opening volatility not applicable",symbols});
for(let i=1;i<=60;i++){
 const end=anchor+i*60000;await new Promise(r=>setTimeout(r,Math.max(0,end+3000-Date.now())));
 for(const s of states){
  const rows=[...s.bars.values()].filter(b=>Date.parse(b.t)<end);
  const before=riskObservation(rows,anchor,end,s.ready&&s.socket.readyState===WebSocket.OPEN);
  const stale=riskObservation(rows,anchor,end,false);
  if(stale.flags.B!==null||stale.flags.F!==null)throw Error("Stale feed did not fail closed");
  s.staleChecks++;s.closed=i;if(before.flags.B===null||before.flags.F===null)s.unavailable++;
  log({event:"closed-minute",symbol:s.symbol,minute:i,coveragePct:before.coveragePct,B:before.flags.B,C:"not applicable",F:before.flags.F,staleB:stale.flags.B,staleF:stale.flags.F,quotes:s.quotes,trades:s.trades,late:s.late,errors:s.errors});
 }
}
for(const s of states){log({event:"summary",symbol:s.symbol,ready:s.ready,quotes:s.quotes,trades:s.trades,closedMinutes:s.closed,realBars:s.bars.size,unavailableMinutes:s.unavailable,staleChecks:s.staleChecks,late:s.late,errors:s.errors,connections:1,restRequests:0,rendering:"not tested by this harness"});s.socket.close();if(!s.ready||!s.trades||s.errors)process.exitCode=1}
