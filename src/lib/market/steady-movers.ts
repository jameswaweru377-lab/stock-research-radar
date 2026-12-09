import type {ChartBar} from "./chart-intervals";

/** One stock's "how is it moving today" read-out. Descriptive only: this has not been tested
 * as a predictor of what happens next, and the page says so. */
export type SteadyMover={
 symbol:string;name:string;direction:"up"|"down";
 price:number;changePercent:number;prevClose:number;
 dayHigh:number;dayLow:number;
 /** 0–100: how steady the move has been today (trend fit, holding near the extreme, side of VWAP). */
 steadyScore:number;label:"Steady"|"Choppy"|"Faded";
 trendFit:number;hold:number;vwapShare:number;giveback:number;
 /** Share of today's whole move that came in the single biggest 5-minute bar (spike check). */
 biggestBarShare:number;
 dollarVolume:number;volume:number;volumePace:number|null;
 change5d:number|null;change20d:number|null;
 pastSpikes:number;pastSpikesFaded:number;
 news:{count:number;headline:string|null;url:string|null};
 barsAsOf:string;sparkline:number[];
};

export type SteadyInput={symbol:string;name:string;price:number;changePercent:number;change:number};

const clamp=(x:number)=>Math.max(0,Math.min(1,x));

/** R² of log(price) against time, signed by the slope (positive = rising). */
export function signedTrendFit(closes:readonly number[]){
 const n=closes.length;if(n<3)return 0;
 const y=closes.map(c=>Math.log(c)),xm=(n-1)/2,ym=y.reduce((a,b)=>a+b,0)/n;
 let sxy=0,sxx=0,syy=0;for(let i=0;i<n;i++){const dx=i-xm,dy=y[i]-ym;sxy+=dx*dy;sxx+=dx*dx;syy+=dy*dy;}
 if(syy===0||sxx===0)return 0;
 const r2=(sxy*sxy)/(sxx*syy);return Math.sign(sxy)*r2;
}

/** Score today's 5-minute regular-session bars (oldest first). */
export function scoreSteadiness(input:SteadyInput,bars:readonly ChartBar[],avgDailyVolume:number|null,elapsedShare:number){
 if(bars.length<6||!(input.price>0))return null;
 const direction:"up"|"down"=input.changePercent>=0?"up":"down",sign=direction==="up"?1:-1;
 const prevClose=input.price-input.change;if(!(prevClose>0))return null;
 const dayHigh=Math.max(input.price,...bars.map(b=>b.high)),dayLow=Math.min(input.price,...bars.map(b=>b.low));
 const range=dayHigh-dayLow;
 const hold=range>0?clamp(direction==="up"?(input.price-dayLow)/range:(dayHigh-input.price)/range):0;
 const extreme=direction==="up"?dayHigh:dayLow,totalMove=Math.abs(extreme-prevClose);
 const giveback=totalMove>0?clamp(Math.abs(extreme-input.price)/totalMove):1;
 let vol=0,dollars=0,on=0;
 for(const b of bars){vol+=b.volume;dollars+=(b.vwap??(b.high+b.low+b.close)/3)*b.volume;const vwap=vol>0?dollars/vol:b.close;if(sign*(b.close-vwap)>=0)on++;}
 const vwapShare=on/bars.length;
 const fit=signedTrendFit(bars.map(b=>b.close)),trendFit=clamp(sign*fit);
 const biggest=Math.max(...bars.map((b,i)=>Math.abs(b.close-(i?bars[i-1].close:b.open)))),wholeMove=Math.abs(input.price-prevClose);
 const biggestBarShare=wholeMove>0?clamp(biggest/wholeMove):1;
 const steadyScore=Math.round(100*(0.4*trendFit+0.3*hold+0.3*vwapShare));
 const label:SteadyMover["label"]=giveback>0.5?"Faded":steadyScore>=65&&giveback<=0.35&&biggestBarShare<=0.5?"Steady":"Choppy";
 const volumePace=avgDailyVolume&&avgDailyVolume>0&&elapsedShare>0?vol/(avgDailyVolume*Math.min(1,elapsedShare)):null;
 return {direction,prevClose,dayHigh,dayLow,steadyScore,label,trendFit,hold,vwapShare,giveback,biggestBarShare,dollarVolume:dollars,volume:vol,volumePace,
  barsAsOf:bars.at(-1)!.timestamp,sparkline:bars.map(b=>b.close)};
}

/** Daily context: recent trend and how often big one-day jumps faded the next day. */
export function dailyContext(daily:readonly ChartBar[],sessionDate:string){
 const past=daily.filter(b=>b.timestamp.slice(0,10)<sessionDate);
 const last=past.at(-1)?.close;
 const ago=(n:number)=>past.length>n?past[past.length-1-n].close:null;
 const pct=(a:number|null|undefined,b:number|null)=>a&&b?100*(a/b-1):null;
 let pastSpikes=0,pastSpikesFaded=0;
 for(let i=1;i<past.length;i++){
  if(past[i].close/past[i-1].close-1>=0.2){pastSpikes++;const next=past[i+1];if(next&&next.close/past[i].close-1<=-0.1)pastSpikesFaded++;}
 }
 const avgDailyVolume=past.length>=5?past.slice(-20).reduce((s,b)=>s+b.volume,0)/Math.min(20,past.length):null;
 return {change5d:pct(last,ago(5)),change20d:pct(last,ago(20)),pastSpikes,pastSpikesFaded,avgDailyVolume};
}

export const steadyFilters={minPrice:1,minDollarVolume:2_000_000,minChangePercent:5};

export type SteadyMoversResult={
 status:"ok"|"unavailable";reason:string|null;session:"regular"|"last-completed"|null;sessionDate:string|null;
 barsAsOf:string|null;rankedAt:string|null;candidates:number;rows:SteadyMover[];
 source:string;
};
