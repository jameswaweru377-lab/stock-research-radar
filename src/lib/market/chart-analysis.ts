import {relativeVolume as volumeRatio} from "../facts";
import type {ChartBar} from "./chart-intervals";

export type StructureEvent={kind:"BOS"|"CHoCH"|"Liquidity sweep"|"Bullish FVG"|"Bearish FVG"|"Bullish order block"|"Bearish order block"|"Morning Star"|"Evening Star"|"Bullish Engulfing"|"Bearish Engulfing"|"Hammer"|"Shooting Star"|"Doji";direction:"bullish"|"bearish"|"neutral";level:number;index:number;timestamp:string;detail:string};
export type TradePlan={action:"BUY"|"SELL"|"WAIT";stage:"confirmed"|"watch"|"none";confidence:"high"|"moderate"|"low"|"insufficient";entryReference:number|null;invalidation:number|null;target1:number|null;target2:number|null;riskReward:number|null;confirmations:number;required:number;reasons:string[]};
export type ChartSignal={tradePlan:TradePlan;label:"BULLISH SETUP"|"BULLISH WATCH"|"WAIT"|"BEARISH WATCH"|"BEARISH SETUP";bias:"bullish"|"bearish"|"neutral";score:number|null;confidence:"low"|"moderate"|"strong"|"insufficient";asOf:string|null;reasons:string[];events:StructureEvent[];indicators:{ema9:number|null;ema20:number|null;rsi14:number|null;relativeVolume:number|null}};
const avg=(v:number[])=>v.length?v.reduce((a,b)=>a+b,0)/v.length:null;
function ema(values:number[],period:number){if(values.length<period)return null;const k=2/(period+1);let value=avg(values.slice(0,period))!;for(const n of values.slice(period))value=n*k+value*(1-k);return value;}
function rsi(values:number[],period=14){if(values.length<=period)return null;let gain=0,loss=0;for(let i=values.length-period;i<values.length;i++){const d=values[i]-values[i-1];if(d>0)gain+=d;else loss-=d;}if(loss===0)return gain===0?50:100;const rs=gain/loss;return 100-100/(1+rs);}
function valid(b:ChartBar){return Number.isFinite(Date.parse(b.timestamp))&&[b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)&&b.open>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&b.low>0&&b.volume>=0;}
type Pivot={index:number;price:number};
function pivots(bars:ChartBar[],high:boolean):Pivot[]{const out:Pivot[]=[];for(let i=2;i<bars.length-2;i++){const p=high?bars[i].high:bars[i].low;const around=[bars[i-2],bars[i-1],bars[i+1],bars[i+2]].map(b=>high?b.high:b.low);if(around.every(v=>high?p>v:p<v))out.push({index:i,price:p});}return out;}
/** Candlestick formations on the completed bar at index i (uses bars i-2..i). Descriptive only, not signals. */
export function candlePatternsAt(b:readonly ChartBar[],i:number):StructureEvent[]{
 const events:StructureEvent[]=[];const last=b[i],prev=b[i-1];if(!last||!prev)return events;
 const body=(v:ChartBar)=>Math.abs(v.close-v.open),upper=(v:ChartBar)=>v.high-Math.max(v.open,v.close),lower=(v:ChartBar)=>Math.min(v.open,v.close)-v.low,range=(v:ChartBar)=>v.high-v.low;
 if(range(last)>0&&body(last)<=range(last)*.1)events.push({kind:"Doji",direction:"neutral",level:last.close,index:i,timestamp:last.timestamp,detail:"Small real body indicates indecision; direction needs confirmation."});
 if(range(last)>0&&body(last)<=range(last)*.35&&lower(last)>=Math.max(body(last)*2,range(last)*.45)&&upper(last)<=range(last)*.2)events.push({kind:"Hammer",direction:"bullish",level:last.low,index:i,timestamp:last.timestamp,detail:"Long lower shadow with a compact real body; stronger after a decline."});
 if(range(last)>0&&body(last)<=range(last)*.35&&upper(last)>=Math.max(body(last)*2,range(last)*.45)&&lower(last)<=range(last)*.2)events.push({kind:"Shooting Star",direction:"bearish",level:last.high,index:i,timestamp:last.timestamp,detail:"Long upper shadow with a compact real body; stronger after an advance."});
 if(prev.close<prev.open&&last.close>last.open&&last.open<=prev.close&&last.close>=prev.open&&body(last)>body(prev))events.push({kind:"Bullish Engulfing",direction:"bullish",level:last.low,index:i,timestamp:last.timestamp,detail:"Bullish real body engulfs the previous bearish real body."});
 if(prev.close>prev.open&&last.close<last.open&&last.open>=prev.close&&last.close<=prev.open&&body(last)>body(prev))events.push({kind:"Bearish Engulfing",direction:"bearish",level:last.high,index:i,timestamp:last.timestamp,detail:"Bearish real body engulfs the previous bullish real body."});
 if(i<2)return events;const first=b[i-2],middle=prev;
 if(first.close<first.open&&body(first)>(first.high-first.low)*.5&&body(middle)<body(first)*.35&&last.close>last.open&&last.close>=(first.open+first.close)/2)events.push({kind:"Morning Star",direction:"bullish",level:Math.min(first.low,middle.low,last.low),index:i,timestamp:last.timestamp,detail:"Three-candle bullish reversal formation; context and follow-through matter."});
 if(first.close>first.open&&body(first)>(first.high-first.low)*.5&&body(middle)<body(first)*.35&&last.close<last.open&&last.close<=(first.open+first.close)/2)events.push({kind:"Evening Star",direction:"bearish",level:Math.max(first.high,middle.high,last.high),index:i,timestamp:last.timestamp,detail:"Three-candle bearish reversal formation; context and follow-through matter."});
 return events;
}
/** Every candlestick formation across completed bars (the newest bar is excluded while it may still be forming). */
export function candlePatternHistory(bars:readonly ChartBar[],excludeLatest=true):StructureEvent[]{
 const completed=excludeLatest?bars.slice(0,-1):bars;const out:StructureEvent[]=[];
 for(let i=1;i<completed.length;i++)if(valid(completed[i])&&valid(completed[i-1])&&(i<2||valid(completed[i-2])))out.push(...candlePatternsAt(completed,i));
 return out;
}
export function analyzeChart(bars:ChartBar[],includeRelativeVolume=true,excludeLatest=true):ChartSignal{
 const empty:ChartSignal={tradePlan:{action:"WAIT",stage:"none",confidence:"insufficient",entryReference:null,invalidation:null,target1:null,target2:null,riskReward:null,confirmations:0,required:4,reasons:["At least 60 valid completed candles are required for a trade plan."]},label:"WAIT",bias:"neutral",score:null,confidence:"insufficient",asOf:bars.at(-1)?.timestamp??null,reasons:["Not enough verified OHLCV observations."],events:[],indicators:{ema9:null,ema20:null,rsi14:null,relativeVolume:null}};
 if(!Array.isArray(bars)||bars.length<25||!bars.every(valid))return empty;
 // Exclude the newest bar because it may still be forming on live intervals.
 const completed=excludeLatest?bars.slice(0,-1):bars;
 const b=completed.slice(-240),last=b.at(-1)!,prev=b.at(-2)!;
 if(b.length<25)return empty;
 const closes=b.map(x=>x.close),volumes=b.slice(-21,-1).map(x=>x.volume),baseVolume=avg(volumes);
 const e9=ema(closes,9),e20=ema(closes,20),r=rsi(closes),rv=includeRelativeVolume?volumeRatio(last.volume,baseVolume):null;
 const highs=pivots(b,true),lows=pivots(b,false),lastHigh=highs.at(-1),lastLow=lows.at(-1);
 const events:StructureEvent[]=[];
 events.push(...candlePatternsAt(b,b.length-1));
 if(lastHigh&&last.close>lastHigh.price&&prev.close<=lastHigh.price)events.push({kind:"BOS",direction:"bullish",level:lastHigh.price,index:b.length-1,timestamp:last.timestamp,detail:"Closed above the latest confirmed swing high."});
 if(lastLow&&last.close<lastLow.price&&prev.close>=lastLow.price)events.push({kind:"BOS",direction:"bearish",level:lastLow.price,index:b.length-1,timestamp:last.timestamp,detail:"Closed below the latest confirmed swing low."});
 if(highs.length>=2&&lows.length>=2){const h=highs.slice(-2),l=lows.slice(-2);const up=h[1].price>h[0].price&&l[1].price>l[0].price;const down=h[1].price<h[0].price&&l[1].price<l[0].price;
  if(up&&events.some(e=>e.direction==="bearish"&&e.kind==="BOS"))events.push({kind:"CHoCH",direction:"bearish",level:lastLow!.price,index:b.length-1,timestamp:last.timestamp,detail:"Bearish break against the prior higher-high, higher-low structure."});
  if(down&&events.some(e=>e.direction==="bullish"&&e.kind==="BOS"))events.push({kind:"CHoCH",direction:"bullish",level:lastHigh!.price,index:b.length-1,timestamp:last.timestamp,detail:"Bullish break against the prior lower-high, lower-low structure."});
 }
 // Liquidity sweeps require a wick through a confirmed swing and a close back inside.
 if(lastHigh&&last.high>lastHigh.price&&last.close<lastHigh.price)events.push({kind:"Liquidity sweep",direction:"bearish",level:lastHigh.price,index:b.length-1,timestamp:last.timestamp,detail:"Price ran above a confirmed swing high, then closed back below it."});
 if(lastLow&&last.low<lastLow.price&&last.close>lastLow.price)events.push({kind:"Liquidity sweep",direction:"bullish",level:lastLow.price,index:b.length-1,timestamp:last.timestamp,detail:"Price ran below a confirmed swing low, then closed back above it."});
 // Three-candle fair-value gaps.
 const a=b.at(-3)!;if(last.low>a.high)events.push({kind:"Bullish FVG",direction:"bullish",level:(last.low+a.high)/2,index:b.length-1,timestamp:last.timestamp,detail:"Three-candle imbalance between the first high and third low."});
 if(last.high<a.low)events.push({kind:"Bearish FVG",direction:"bearish",level:(last.high+a.low)/2,index:b.length-1,timestamp:last.timestamp,detail:"Three-candle imbalance between the first low and third high."});
 // Approximate order block: last opposite candle before a displacement close through a swing.
 const displacement=Math.abs(last.close-last.open)>Math.max((last.high-last.low)*.65,(last.close*.002));
 if(displacement&&lastHigh&&last.close>lastHigh.price){const ob=b.slice(-5,-1).find(x=>x.close<x.open);if(ob)events.push({kind:"Bullish order block",direction:"bullish",level:(ob.open+ob.close)/2,index:b.length-1,timestamp:last.timestamp,detail:"Last bearish candle before a displacement close above structure."});}
 if(displacement&&lastLow&&last.close<lastLow.price){const ob=b.slice(-5,-1).find(x=>x.close>x.open);if(ob)events.push({kind:"Bearish order block",direction:"bearish",level:(ob.open+ob.close)/2,index:b.length-1,timestamp:last.timestamp,detail:"Last bullish candle before a displacement close below structure."});}
 let bull=0,bear=0;const reasons:string[]=[];
 if(e9!==null&&e20!==null){if(e9>e20&&last.close>e9){bull+=2;reasons.push("Price is above rising short-term EMA alignment.");}else if(e9<e20&&last.close<e9){bear+=2;reasons.push("Price is below falling short-term EMA alignment.");}}
 if(r!==null){if(r>=52&&r<=72){bull++;reasons.push("RSI supports positive momentum without an extreme reading.");}else if(r<=48&&r>=28){bear++;reasons.push("RSI supports negative momentum without an extreme reading.");}else if(r>72)reasons.push("RSI is overbought. Avoid treating strength as a fresh entry by itself.");else if(r<28)reasons.push("RSI is oversold. A reversal still needs confirmation.");}
 if(rv!==null&&rv>=1.5){const dir=last.close>last.open?"bullish":last.close<last.open?"bearish":"neutral";if(dir==="bullish")bull++;if(dir==="bearish")bear++;reasons.push("Latest completed bar volume is "+rv.toFixed(2)+"x the previous 20-bar average.");}
 for(const e of events){if(e.direction==="bullish")bull+=e.kind==="CHoCH"||e.kind==="Liquidity sweep"?2:1;else if(e.direction==="bearish")bear+=e.kind==="CHoCH"||e.kind==="Liquidity sweep"?2:1;reasons.push(e.kind+": "+e.detail);}
 const score=bull-bear,bias=score>=2?"bullish":score<=-2?"bearish":"neutral";
 const label=score>=5?"BULLISH SETUP":score>=2?"BULLISH WATCH":score<=-5?"BEARISH SETUP":score<=-2?"BEARISH WATCH":"WAIT";
 const confidence=Math.abs(score)>=5?"strong":Math.abs(score)>=3?"moderate":"low";
 if(!reasons.length)reasons.push("No confirmed directional confluence. Wait for a completed-candle setup.");
 // A trade plan requires four independent confirmations. A candle pattern alone never creates an entry.
 const trueRanges=b.slice(-15).slice(1).map((bar,i)=>Math.max(bar.high-bar.low,Math.abs(bar.high-b.slice(-15)[i].close),Math.abs(bar.low-b.slice(-15)[i].close)));
 const atr=trueRanges.length?avg(trueRanges):null;
 const priorRsi=rsi(closes.slice(0,-1));
 const bullishTrend=e9!==null&&e20!==null&&e9>e20&&last.close>e20;
 const bearishTrend=e9!==null&&e20!==null&&e9<e20&&last.close<e20;
 const bullishMomentum=r!==null&&priorRsi!==null&&r>=50&&r<=68&&r>=priorRsi;
 const bearishMomentum=r!==null&&priorRsi!==null&&r<=50&&r>=32&&r<=priorRsi;
 const bullishStructure=events.some(e=>e.direction==="bullish"&&(e.kind==="BOS"||e.kind==="CHoCH"||e.kind==="Liquidity sweep"));
 const bearishStructure=events.some(e=>e.direction==="bearish"&&(e.kind==="BOS"||e.kind==="CHoCH"||e.kind==="Liquidity sweep"));
 const bullishBreak=last.close>prev.high;
 const bearishBreak=last.close<prev.low;
 const volumeConfirmed=rv!==null&&rv>=1.2;
 const longChecks=[bullishTrend,bullishMomentum,volumeConfirmed,bullishStructure||bullishBreak];
 const shortChecks=[bearishTrend,bearishMomentum,volumeConfirmed,bearishStructure||bearishBreak];
 const longCount=longChecks.filter(Boolean).length,shortCount=shortChecks.filter(Boolean).length;
 const longReasons=[bullishTrend?"EMA 9 is above EMA 20 and price is above EMA 20.":"Trend alignment is not confirmed.",bullishMomentum?"RSI is in the bullish range and rising.":"Bullish RSI momentum is not confirmed.",volumeConfirmed?"Completed-bar volume is at least 1.2x its prior 20-bar average.":"Relative volume confirmation is missing.",bullishStructure?"Bullish structure event confirmed.":bullishBreak?"Price closed above the previous candle high.":"No bullish structure break or confirmed swing event."];
 const shortReasons=[bearishTrend?"EMA 9 is below EMA 20 and price is below EMA 20.":"Bearish trend alignment is not confirmed.",bearishMomentum?"RSI is in the bearish range and falling.":"Bearish RSI momentum is not confirmed.",volumeConfirmed?"Completed-bar volume is at least 1.2x its prior 20-bar average.":"Relative volume confirmation is missing.",bearishStructure?"Bearish structure event confirmed.":bearishBreak?"Price closed below the previous candle low.":"No bearish structure break or confirmed swing event."];
 let action:TradePlan["action"]="WAIT",stage:TradePlan["stage"]="none",planConfidence:TradePlan["confidence"]="low",entryReference:number|null=null,invalidation:number|null=null,target1:number|null=null,target2:number|null=null,riskReward:number|null=null,confirmations=0,planReasons:string[]=[];
 if(b.length>=60&&atr!==null&&atr>0&&longCount>=3&&longCount>shortCount){action="BUY";stage=longCount===4?"confirmed":"watch";planConfidence=longCount===4?"high":"moderate";confirmations=longCount;planReasons=longReasons;entryReference=last.close;invalidation=Math.min(last.low,last.close-atr*1.2);const risk=entryReference-invalidation;if(risk>0){target1=entryReference+risk*1.5;target2=entryReference+risk*2;riskReward=2;}}
 else if(b.length>=60&&atr!==null&&atr>0&&shortCount>=3&&shortCount>longCount){action="SELL";stage=shortCount===4?"confirmed":"watch";planConfidence=shortCount===4?"high":"moderate";confirmations=shortCount;planReasons=shortReasons;entryReference=last.close;invalidation=Math.max(last.high,last.close+atr*1.2);const risk=invalidation-entryReference;if(risk>0){target1=entryReference-risk*1.5;target2=entryReference-risk*2;riskReward=2;}}
 else{confirmations=Math.max(longCount,shortCount);planReasons=b.length<60?["At least 60 completed candles are required before a trade plan can be considered."]:longCount===shortCount?["Bullish and bearish evidence is mixed, or neither side has enough confirmation.",...longReasons,...shortReasons]:longCount>shortCount?longReasons:shortReasons;}
 const tradePlan:TradePlan={action,stage,confidence:planConfidence,entryReference,invalidation,target1,target2,riskReward,confirmations,required:4,reasons:planReasons};
 return {tradePlan,label,bias,score,confidence,asOf:last.timestamp,reasons,events,indicators:{ema9:e9,ema20:e20,rsi14:r,relativeVolume:rv}};
}
