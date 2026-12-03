import type {MomentumBar} from "./momentum-engine";
const MINUTE=60000;
export type ForwardPath={mark5:number|null;mark15:number|null;high15:number|null;low15:number|null};
const empty:ForwardPath={mark5:null,mark15:null,high15:null,low15:null};

/** Reference the first observed bar open AFTER the decision, never the older signal price.
 * A missing or duplicate bar invalidates that horizon; no extrapolation, no overnight marks.
 */
export function measureForwardPath(bars:MomentumBar[],decisionTime:number):ForwardPath{
 if(!Number.isFinite(decisionTime)||decisionTime%MINUTE!==0)return {...empty};
 const indexed=new Map<number,MomentumBar|null>();
 for(const b of bars){
  const t=Date.parse(b.timestamp);if(t<decisionTime||t>=decisionTime+15*MINUTE||t%MINUTE!==0)continue;
  const valid=[b.open,b.high,b.low,b.close].every(p=>Number.isFinite(p)&&p>0)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&b.high>=b.low;
  indexed.set(t,valid&&!indexed.has(t)?b:null);
 }
 const first=indexed.get(decisionTime);if(!first)return {...empty};
 const path=(n:number)=>Array.from({length:n},(_,i)=>indexed.get(decisionTime+i*MINUTE));
 const five=path(5),fifteen=path(15);
 const mark5=five.every(Boolean)?five[4]!.close/first.open-1:null;
 if(!fifteen.every(Boolean))return {...empty,mark5};
 return {mark5,mark15:fifteen[14]!.close/first.open-1,high15:Math.max(...fifteen.map(b=>b!.high))/first.open-1,low15:Math.min(...fifteen.map(b=>b!.low))/first.open-1};
}

