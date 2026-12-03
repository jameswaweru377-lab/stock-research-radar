/** Versioned research hypotheses, not TA-Lib parity or calibrated signals. Only completed OHLCV. */
import type {MomentumBar} from "./momentum-engine";
export const PATTERN_RULE_VERSION="classical-patterns-v1";
export const PATTERN_NAMES={
 "morning-star":"Morning Star","evening-star":"Evening Star","hammer":"Hammer","shooting-star":"Shooting Star",
 "bullish-engulfing":"Bullish Engulfing","bearish-engulfing":"Bearish Engulfing","doji":"Doji",
 "double-top":"Double Top","double-bottom":"Double Bottom","bull-flag":"Bull Flag","bear-flag":"Bear Flag",
 "head-and-shoulders":"Head and Shoulders","inverse-head-and-shoulders":"Inverse Head and Shoulders",
} as const;
export type PatternId=keyof typeof PATTERN_NAMES;
export type PatternEvidence={id:PatternId;direction:"bullish"|"bearish"|"neutral";minutes:number;closedAt:string;level:number|null;variant?:string};
export type HorizonReturns={return5m:number|null;return15m:number|null;return60m:number|null};
export type PatternContext={version:string;patterns:PatternEvidence[];closedAt:string|null;horizons:HorizonReturns;frames:{minutes:number;closedBars:number}[]};
const M=60000;
const body=(b:MomentumBar)=>Math.abs(b.close-b.open);
const hi=(b:MomentumBar)=>Math.max(b.close,b.open);
const lo=(b:MomentumBar)=>Math.min(b.close,b.open);
const range=(b:MomentumBar)=>b.high-b.low;
const valid=(b:MomentumBar)=>Number.isFinite(Date.parse(b.timestamp))&&[b.open,b.high,b.low,b.close].every(x=>Number.isFinite(x)&&x>0)&&b.high>=hi(b)&&b.low<=lo(b)&&Number.isSafeInteger(b.volume)&&b.volume>0;
const average=(a:number[])=>a.reduce((s,n)=>s+n,0)/a.length;
function contiguous(bars:MomentumBar[],minutes:number){return bars.every((b,i)=>valid(b)&&Date.parse(b.timestamp)%M===0&&(i===0||Date.parse(b.timestamp)-Date.parse(bars[i-1].timestamp)===minutes*M));}
function volatility(bars:MomentumBar[]):number {
 const t=bars.slice(-15);return average(t.slice(1).map((b,i)=>Math.max(range(b),Math.abs(b.high-t[i].close),Math.abs(b.low-t[i].close))));
}
function trend(before:MomentumBar[],dir:1|-1,atr:number){
 const t=before.slice(-6);
 if(t.length<4)return false;
 const delta=dir*(t.at(-1)!.close-t[0].close);
 const steps=t.slice(1).filter((b,i)=>dir*(b.close-t[i].close)>0).length;
 return delta>=.75*atr&&steps>=Math.ceil((t.length-1)*.6);
}
type Pivot={i:number;price:number};
function pivots(b:MomentumBar[],high:boolean):Pivot[]{
 const out:Pivot[]=[];
 for(let i=2;i<b.length-2;i++){
  const price=high?b[i].high:b[i].low;
  const around=[b[i-2],b[i-1],b[i+1],b[i+2]].map(x=>high?x.high:x.low);
  if(around.every(x=>high?price>x:price<x))out.push({i,price});
 }
 return out;
}
const min=(bars:MomentumBar[])=>Math.min(...bars.map(b=>b.low));
const max=(bars:MomentumBar[])=>Math.max(...bars.map(b=>b.high));
function structure(b:MomentumBar[],atr:number,emit:(id:PatternId,direction:PatternEvidence["direction"],level:number|null,variant?:string)=>void){
 const last=b.at(-1)!,prev=b.at(-2)!;
 // Only pivots with two already-closed candles to their right exist at decision time.
 // Exclude the confirmation bar from pivot search; prevent retroactive "signals".
 const prior=b.slice(0,-1), buffered=.1*atr;
 for(const top of [true,false]){
  const points=pivots(prior,top),level=(t:MomentumBar[])=>top?min(t):max(t);
  const crossed=(a:number,z=a)=>top?last.close<a-buffered&&prev.close>=z-buffered:last.close>a+buffered&&prev.close<=z+buffered;
  const distance=(a:number,z:number)=>top?a-z:z-a;
  const tolerance=(a:number,z:number)=>Math.max(.5*atr,.006*(a+z)/2);
  const a=points.at(-2),c=points.at(-1);
  if(a&&c&&c.i-a.i>=4&&c.i-a.i<=28&&b.length-1-c.i<=12&&Math.abs(a.price-c.price)<=tolerance(a.price,c.price)){
   const neck=level(b.slice(a.i+1,c.i));
   if(Math.min(distance(a.price,neck),distance(c.price,neck))>=1.5*atr&&
    trend(b.slice(0,a.i+1),top?1:-1,atr)&&crossed(neck))emit(top?"double-top":"double-bottom",top?"bearish":"bullish",neck);
  }
  const left=points.at(-3),head=points.at(-2),right=points.at(-1);
  if(left&&head&&right&&head.i-left.i>=4&&right.i-head.i>=4&&head.i-left.i<=18&&right.i-head.i<=18&&b.length-1-right.i<=12&&
   Math.abs(left.price-right.price)<=tolerance(left.price,right.price)&&Math.min(distance(head.price,left.price),distance(head.price,right.price))>=.75*atr&&trend(b.slice(0,left.i+1),top?1:-1,atr)){
   const l1=b.slice(left.i+1,head.i),l2=b.slice(head.i+1,right.i);
   const n1=level(l1),n2=level(l2);
   const i1=left.i+1+l1.findIndex(x=>(top?x.low:x.high)===n1),i2=head.i+1+l2.findIndex(x=>(top?x.low:x.high)===n2);
   const slope=(n2-n1)/(i2-i1),neck=n2+slope*(b.length-1-i2);
   if(Math.abs(n2-n1)<=atr&&Math.min(distance(left.price,n1),distance(right.price,n2))>=atr&&crossed(neck,neck-slope))
    emit(top?"head-and-shoulders":"inverse-head-and-shoulders",top?"bearish":"bullish",neck);
  }
 }
 // Pole + bounded counter-trend flag + fresh close beyond the entire consolidation range.
 for(const dir of [1,-1] as const){
  let found=false;
  for(let n=3;n<=8&&!found;n++)for(let poleSize=4;poleSize<=6&&!found;poleSize++){
   const flag=b.slice(-n-1,-1),pole=b.slice(-n-poleSize-1,-n-1);
   if(flag.length!==n||pole.length!==poleSize)continue;
   const impulse=dir*(pole.at(-1)!.close-pole[0].open);
   const ranges=pole.slice(1).filter((v,i)=>dir*(v.close-pole[i].close)>0).length;
   const retreat=dir===1?pole.at(-1)!.close-min(flag):max(flag)-pole.at(-1)!.close;
   const flagLevel=dir===1?max(flag):min(flag);
   if(impulse>=2.5*atr&&ranges>=Math.ceil((poleSize-1)*.66)&&retreat>=.1*impulse&&retreat<=.6*impulse&&
    dir*(flag.at(-1)!.close-flag[0].close)<0&&max(flag)-min(flag)<=.65*impulse&&
    dir*(last.close-flagLevel)>.1*atr&&dir*(prev.close-flagLevel)<=.1*atr&&last.volume>=1.1*average(flag.map(x=>x.volume))){
    emit(dir===1?"bull-flag":"bear-flag",dir===1?"bullish":"bearish",flagLevel);found=true;
   }
  }
 }
}
export function detectPatterns(bars:MomentumBar[],minutes:number):PatternEvidence[]{
 if(![1,5].includes(minutes)||bars.length<5||bars.length>390||!contiguous(bars,minutes))return [];
 const b=bars.slice(-60),last=b.at(-1)!,prev=b.at(-2)!,first=b.at(-3)!;
 const atr=volatility(b.slice(0,-1));
 if(!Number.isFinite(atr)||atr<=0||range(last)<=0)return [];
 const hits:PatternEvidence[]=[];
 const emit=(id:PatternId,direction:PatternEvidence["direction"],level:number|null,variant?:string)=>{
  if(!hits.some(p=>p.id===id))hits.push({id,direction,minutes,closedAt:new Date(Date.parse(last.timestamp)+minutes*M).toISOString(),level,...(variant?{variant}:{})});
 };
 const small=body(last)<=.1*range(last)&&range(last)>=.25*atr;
 if(small)emit("doji","neutral",null);
 const lower=lo(last)-last.low,upper=last.high-hi(last);
 if(!small&&range(last)>=.5*atr&&body(last)<=.382*range(last)&&lower>=2*body(last)&&upper<=.2*range(last)&&trend(b.slice(0,-1),-1,atr))emit("hammer","bullish",last.low);
 if(!small&&range(last)>=.5*atr&&body(last)<=.382*range(last)&&upper>=2*body(last)&&lower<=.2*range(last)&&trend(b.slice(0,-1),1,atr))emit("shooting-star","bearish",last.high);
 const engulf=lo(last)<=lo(prev)&&hi(last)>=hi(prev)&&body(last)>body(prev)&&body(last)>=.4*atr&&body(prev)>0;
 if(engulf&&prev.close<prev.open&&last.close>last.open&&trend(b.slice(0,-2),-1,atr))emit("bullish-engulfing","bullish",Math.min(prev.low,last.low));
 if(engulf&&prev.close>prev.open&&last.close<last.open&&trend(b.slice(0,-2),1,atr))emit("bearish-engulfing","bearish",Math.max(prev.high,last.high));
 const star=body(first)>=.7*atr&&body(prev)<=.35*body(first)&&body(last)>=.5*body(first);
 if(star&&first.close<first.open&&hi(prev)<=first.close+.15*body(first)&&last.close>last.open&&last.close>=first.close+.5*body(first)&&trend(b.slice(0,-3),-1,atr))
  emit("morning-star","bullish",Math.min(first.low,prev.low,last.low),hi(prev)<first.close?"body-gap":"intraday-adapted");
 if(star&&first.close>first.open&&lo(prev)>=first.close-.15*body(first)&&last.close<last.open&&last.close<=first.close-.5*body(first)&&trend(b.slice(0,-3),1,atr))
  emit("evening-star","bearish",Math.max(first.high,prev.high,last.high),lo(prev)>first.close?"body-gap":"intraday-adapted");
 if(b.length>=10)structure(b,atr,emit);
 return hits;
}
export function patternHorizonReturns(bars:MomentumBar[]):HorizonReturns{
 const r=(n:number)=>bars.length>n&&contiguous(bars.slice(-n-1),1)?bars.at(-1)!.close/bars.at(-n-1)!.close-1:null;
 return {return5m:r(5),return15m:r(15),return60m:r(60)};
}
export function analyzePatternTimeframes(bars:MomentumBar[],sessionStart:number,now:number):PatternContext{
 const empty:PatternContext={version:PATTERN_RULE_VERSION,patterns:[],closedAt:null,horizons:patternHorizonReturns([]),frames:[]};
 if(!Number.isFinite(sessionStart)||!Number.isFinite(now)||bars.length>390)return empty;
 const closed=bars.filter(b=>Date.parse(b.timestamp)>=sessionStart&&Date.parse(b.timestamp)+M<=now);
 if(!closed.length||closed.some((b,i)=>!valid(b)||(Date.parse(b.timestamp)-sessionStart)%M!==0||(i>0&&Date.parse(b.timestamp)<=Date.parse(closed[i-1].timestamp))))return empty;
 const tail=closed.slice(-1);
 for(let i=closed.length-2;i>=0;i--){if(Date.parse(tail[0].timestamp)-Date.parse(closed[i].timestamp)!==M)break;tail.unshift(closed[i]);}
 const t=Date.parse(tail.at(-1)!.timestamp)+M;
 if(now-t>120000)return empty;
 const five:MomentumBar[]=[];
 for(let i=0;i+5<=tail.length;i++){
  if((Date.parse(tail[i].timestamp)-sessionStart)%(5*M)!==0)continue;
  const group=tail.slice(i,i+5);
  five.push({timestamp:group[0].timestamp,open:group[0].open,close:group[4].close,high:max(group),low:min(group),volume:group.reduce((s,b)=>s+b.volume,0)});
  i+=4;
 }
 const freshFive=five.length&&now-(Date.parse(five.at(-1)!.timestamp)+5*M)<=7*M;
 return {version:PATTERN_RULE_VERSION,closedAt:new Date(t).toISOString(),horizons:patternHorizonReturns(tail),
  patterns:[...detectPatterns(tail,1),...(freshFive?detectPatterns(five,5):[])],frames:[{minutes:1,closedBars:tail.length},{minutes:5,closedBars:five.length}]};
}
