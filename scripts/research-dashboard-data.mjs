// Compact read-only view of execution results, shared by the producer and dashboard.
export const keys=["S1-long","S1-short","S2-long","S2-short","S3-long","S3-short"];
const finite=Number.isFinite;
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const order=(a,b)=>String(a.exit??a.entry??"").localeCompare(String(b.exit??b.entry??""))||a.symbol.localeCompare(b.symbol)||a.strategy.localeCompare(b.strategy)||a.side.localeCompare(b.side);
export function compact(events,summary=null){
 const rows=events.filter(e=>keys.includes(e.strategy+"-"+e.side)&&typeof e.symbol==="string");
 const cards=Object.fromEntries(keys.map(key=>{
  const group=rows.filter(e=>e.strategy+"-"+e.side===key),closed=group.filter(e=>finite(e.gross)),net=closed.filter(e=>finite(e.net)).sort(order);
  let sum=0,gain=0,loss=0,wins=0,points=[0],stride=Math.max(1,Math.ceil(net.length/59));
  for(let i=0;i<net.length;i++){let v=net[i].net;sum+=v;gain+=Math.max(0,v);loss+=Math.max(0,-v);if(v>0)wins++;if((i+1)%stride===0||i===net.length-1)points.push(sum)}
  const final=summary?.results?.[key];
  return [key,{n:final?.n??closed.length,costed:final?.net?.n??net.length,winRate:final?.net?.winRate??(net.length?wins/net.length:null),avgNet:final?.net?.mean??mean(net.map(e=>e.net)),pf:final?.net?.pf??(loss?gain/loss:null),pctStopped:final?.pctStopped??(closed.length?100*closed.filter(e=>e.status==="stop").length/closed.length:null),spark:net.length?points:[],qualifies:final?.qualifies??null,checks:final?.checks??null}];
 }));
 const latest=rows.filter(e=>finite(e.gross)).sort(order).slice(-15).reverse().map(e=>({time:e.exit??e.entry,symbol:e.symbol,strategy:e.strategy,side:e.side,net:finite(e.net)?e.net:null,reason:e.status}));
 return {cards,latest};
}
