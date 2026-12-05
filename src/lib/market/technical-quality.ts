import type {ChartBar} from "./chart-intervals";
import type {Direction} from "./technical-signals";
import {atr} from "./chart-tools";
export const QUALITY_VERSION="quality-v3-research";
export type QualityProfile="liquid"|"thin"|"unknown";
export type QualityResult={regime:"trend"|"range"|"unknown";profile:QualityProfile;setup:"breakout"|"reversal"|null;direction:Direction|null;score:number;reasons:string[];stop:number|null;target:number|null};
/** Fixed pre-registered research rules. Profiles refer to observed venue liquidity, not market cap or float. */
export function assessQuality(bars:ChartBar[],spreadBps:number|null):QualityResult{
 const empty:QualityResult={regime:"unknown",profile:"unknown",setup:null,direction:null,score:0,reasons:[],stop:null,target:null};
 if(bars.length<60||bars.some((b,i)=>![b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)||b.low<=0||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)||b.volume<0||!Number.isFinite(Date.parse(b.timestamp))||(i>0&&Date.parse(b.timestamp)-Date.parse(bars[i-1].timestamp)!==60000)))return {...empty,reasons:["Contiguous valid closed history required"]};
 const b=bars.at(-1)!,previous=bars.at(-2)!,range=atr(bars).at(-1);
 if(!range||range<=0)return {...empty,reasons:["ATR unavailable"]};
 const prior=bars.slice(-22,-2),top=Math.max(...prior.map(x=>x.high)),bottom=Math.min(...prior.map(x=>x.low));
 const path=prior.slice(1).reduce((sum,x,i)=>sum+Math.abs(x.close-prior[i].close),0);
 const drift=prior.at(-1)!.close-prior[0].close,efficiency=path?Math.abs(drift)/path:0;
 const regime=efficiency>=.35?"trend":"range";
 const turnover=prior.reduce((sum,x)=>sum+x.close*x.volume,0)/prior.length;
 const profile:QualityProfile=turnover>=100000?"liquid":turnover>=10000?"thin":"unknown";
 const avgVolume=prior.reduce((sum,x)=>sum+x.volume,0)/prior.length;
 const relative=avgVolume>0?(b.volume+previous.volume)/(2*avgVolume):0;
 const sign=(d:Direction)=>d==="bullish"?1:-1;
 const breakout:Direction|null=previous.close>top&&b.close>top?"bullish":previous.close<bottom&&b.close<bottom?"bearish":null;
 const reversal:Direction|null=previous.low<bottom&&previous.close>bottom&&b.close>previous.high?"bullish":previous.high>top&&previous.close<top&&b.close<previous.low?"bearish":null;
 const direction=breakout??reversal,setup=breakout?"breakout":reversal?"reversal":null;
 const reasons:string[]=[];
 if(!direction||!setup)return {...empty,regime,profile,reasons:["No two-candle breakout or failed-break reversal"]};
 const side=sign(direction),level=direction==="bullish"?top:bottom;
 const reversalLevel=direction==="bullish"?bottom:top;
 const distance=side*(b.close-(setup==="breakout"?level:reversalLevel));
 const closeLocation=(b.close-b.low)/Math.max(b.high-b.low,Number.EPSILON);
 if(setup==="breakout"&&(regime!=="trend"||side*drift<=0))reasons.push("Breakout not aligned with trending regime");
 if(setup==="reversal"&&regime==="trend"&&side*drift<0&&efficiency>.65)reasons.push("Reversal against strong trend");
 if(direction==="bullish"?closeLocation<.65:closeLocation>.35)reasons.push("Weak close / rejection");
 if(distance>2.5*range)reasons.push("Overextended from structure");
 if(relative<(profile==="thin"?1.8:1.25))reasons.push("Insufficient relative volume");
 if(profile==="unknown")reasons.push("Insufficient observed dollar liquidity");
 if(spreadBps===null||!Number.isFinite(spreadBps)||spreadBps<0||spreadBps>(profile==="thin"?35:25))reasons.push("Spread unavailable or too wide for profile");
 const structure=setup==="breakout"?level:direction==="bullish"?previous.low:previous.high;
 const stop=structure-side*.5*range,risk=side*(b.close-stop),target=b.close+side*2*risk;
 if(risk<.5*range||risk>3*range||stop<=0||target<=0)reasons.push("Structure risk outside ATR bounds");
 if(spreadBps!==null&&risk/b.close*10000<Math.max(25,spreadBps*2))reasons.push("Risk distance too small relative to friction");
 return {regime,profile,setup,direction,score:Math.max(0,100-reasons.length*20),reasons,stop:reasons.length?null:stop,target:reasons.length?null:target};
}

export const ROLLING_QUALITY_VERSION="quality-v4-rolling-research";
/** Separate experiment: all calculations use the last 60 exact closed minutes.
 * Earlier venue gaps do not poison the remainder of an otherwise valid session.
 */
export function assessRollingQuality(bars:ChartBar[],spreadBps:number|null):QualityResult{
 return assessQuality(bars.slice(-60),spreadBps);
}
