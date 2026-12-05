import type {ChartBar} from "./chart-intervals";

export type StructureEvent={kind:"BOS"|"CHoCH"|"Liquidity sweep"|"Bullish FVG"|"Bearish FVG"|"Bullish order block"|"Bearish order block"|"Morning Star"|"Evening Star"|"Bullish Engulfing"|"Bearish Engulfing"|"Hammer"|"Shooting Star"|"Doji";direction:"bullish"|"bearish"|"neutral";level:number;index:number;timestamp:string;detail:string};
export type ChartSignal={label:"BULLISH SETUP"|"BULLISH WATCH"|"WAIT"|"BEARISH WATCH"|"BEARISH SETUP";bias:"bullish"|"bearish"|"neutral";score:number|null;confidence:"low"|"moderate"|"strong"|"insufficient";asOf:string|null;reasons:string[];events:StructureEvent[];indicators:{ema9:number|null;ema20:number|null;rsi14:number|null;relativeVolume:number|null}};
const avg=(v:number[])=>v.length?v.reduce((a,b)=>a+b,0)/v.length:null;
function ema(values:number[],period:number){if(values.length<period)return null;const k=2/(period+1);let value=avg(values.slice(0,period))!;for(const n of values.slice(period))value=n*k+value*(1-k);return value;}
function rsi(values:number[],period=14){if(values.length<=period)return null;let gain=0,loss=0;for(let i=values.length-period;i<values.length;i++){const d=values[i]-values[i-1];if(d>0)gain+=d;else loss-=d;}if(loss===0)return gain===0?50:100;const rs=gain/loss;return 100-100/(1+rs);}
function valid(b:ChartBar){return Number.isFinite(Date.parse(b.timestamp))&&[b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)&&b.open>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&b.low>0&&b.volume>=0;}
type Pivot={index:number;price:number};
function pivots(bars:ChartBar[],high:boolean):Pivot[]{const out:Pivot[]=[];for(let i=2;i<bars.length-2;i++){const p=high?bars[i].high:bars[i].low;const around=[bars[i-2],bars[i-1],bars[i+1],bars[i+2]].map(b=>high?b.high:b.low);if(around.every(v=>high?p>v:p<v))out.push({index:i,price:p});}return out;}
export function analyzeChart(bars:ChartBar[],includeRelativeVolume=true,excludeLatest=true):ChartSignal{
 const empty:ChartSignal={label:"WAIT",bias:"neutral",score:null,confidence:"insufficient",asOf:bars.at(-1)?.timestamp??null,reasons:["Not enough verified OHLCV observations."],events:[],indicators:{ema9:null,ema20:null,rsi14:null,relativeVolume:null}};
 if(!Array.isArray(bars)||bars.length<25||!bars.every(valid))return empty;
 // Exclude the newest bar because it may still be forming on live intervals.
 const completed=excludeLatest?bars.slice(0,-1):bars;
 const b=completed.slice(-240),last=b.at(-1)!,prev=b.at(-2)!;
 if(b.length<25)return empty;
 const closes=b.map(x=>x.close),volumes=b.slice(-21,-1).map(x=>x.volume),baseVolume=avg(volumes);
 const e9=ema(closes,9),e20=ema(closes,20),r=rsi(closes),rv=includeRelativeVolume&&baseVolume&&baseVolume>0?last.volume/baseVolume:null;
 const highs=pivots(b,true),lows=pivots(b,false),lastHigh=highs.at(-1),lastLow=lows.at(-1);
 const events:StructureEvent[]=[];
 // Basic completed-bar candlestick formations. These are descriptive evidence, not standalone signals.
 const body=(v:ChartBar)=>Math.abs(v.close-v.open),upper=(v:ChartBar)=>v.high-Math.max(v.open,v.close),lower=(v:ChartBar)=>Math.min(v.open,v.close)-v.low,range=(v:ChartBar)=>v.high-v.low;
 if(range(last)>0&&body(last)<=range(last)*.1)events.push({kind:"Doji",direction:"neutral",level:last.close,index:b.length-1,timestamp:last.timestamp,detail:"Small real body indicates indecision; direction needs confirmation."});
 if(range(last)>0&&body(last)<=range(last)*.35&&lower(last)>=Math.max(body(last)*2,range(last)*.45)&&upper(last)<=range(last)*.2)events.push({kind:"Hammer",direction:"bullish",level:last.low,index:b.length-1,timestamp:last.timestamp,detail:"Long lower shadow with a compact real body; stronger after a decline."});
 if(range(last)>0&&body(last)<=range(last)*.35&&upper(last)>=Math.max(body(last)*2,range(last)*.45)&&lower(last)<=range(last)*.2)events.push({kind:"Shooting Star",direction:"bearish",level:last.high,index:b.length-1,timestamp:last.timestamp,detail:"Long upper shadow with a compact real body; stronger after an advance."});
 if(prev.close<prev.open&&last.close>last.open&&last.open<=prev.close&&last.close>=prev.open&&body(last)>body(prev))events.push({kind:"Bullish Engulfing",direction:"bullish",level:last.low,index:b.length-1,timestamp:last.timestamp,detail:"Bullish real body engulfs the previous bearish real body."});
 if(prev.close>prev.open&&last.close<last.open&&last.open>=prev.close&&last.close<=prev.open&&body(last)>body(prev))events.push({kind:"Bearish Engulfing",direction:"bearish",level:last.high,index:b.length-1,timestamp:last.timestamp,detail:"Bearish real body engulfs the previous bullish real body."});
 const first=b.at(-3)!,middle=prev;
 if(first.close<first.open&&body(first)>(first.high-first.low)*.5&&body(middle)<body(first)*.35&&last.close>last.open&&last.close>=(first.open+first.close)/2)events.push({kind:"Morning Star",direction:"bullish",level:Math.min(first.low,middle.low,last.low),index:b.length-1,timestamp:last.timestamp,detail:"Three-candle bullish reversal formation; context and follow-through matter."});
 if(first.close>first.open&&body(first)>(first.high-first.low)*.5&&body(middle)<body(first)*.35&&last.close<last.open&&last.close<=(first.open+first.close)/2)events.push({kind:"Evening Star",direction:"bearish",level:Math.max(first.high,middle.high,last.high),index:b.length-1,timestamp:last.timestamp,detail:"Three-candle bearish reversal formation; context and follow-through matter."});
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
 return {label,bias,score,confidence,asOf:last.timestamp,reasons,events,indicators:{ema9:e9,ema20:e20,rsi14:r,relativeVolume:rv}};
}
