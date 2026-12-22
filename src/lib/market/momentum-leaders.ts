/** Long-term momentum: stocks that have risen steadily for months and still trend up.
 * Classic definition (12-month return skipping the latest month), plus trend, smoothness,
 * drawdown and closeness to the 52-week high, plus SEC profitability when available.
 * Descriptive ranking of the past, not a prediction. */
export type DailyBar={t:string;o:number;h:number;l:number;c:number;v:number};

/** netIncomePrevTtm: net income of the same span a year earlier (Strong and rising list); missing in older files. */
export type MomentumQuality={profitable:boolean|null;netIncomeTtm:number|null;revenueGrowth:number|null;asOf:string|null;netIncomePrevTtm?:number|null};
export type MomentumLeader={
 symbol:string;name:string;sector:string|null;price:number;change1d:number|null;dollarVolume:number;
 r12?:number;r12_1:number;r6:number;r3:number;r1:number;fromHigh:number;drawdown6m:number;upMonths:number;smoothness:number;volatility:number;
 aboveTrend:boolean;score:number;quality:MomentumQuality;sparkline:number[];jumpShare?:number|null;avgVolume20?:number|null;
 earnings?:import("./earnings-estimate").EarningsEstimate|null;
};
export type MomentumLeadersFile={version:1;session:string;generatedAt:string;universe:number;evaluated:number;passed:number;
 qualitySource:string|null;qualityError?:string|null;source:string;
 market?:{asOf:string;close:number;sma200:number;above:boolean;rising:boolean}|null;earningsSource?:string;rows:MomentumLeader[]};

/** minR12_1 raised from 15% to 40% after a pre-registered test (docs/MOMENTUM_MIN_GAIN_PREREGISTRATION.md). */
export const momentumRules={minPrice:5,minDollarVolume:10_000_000,minR12_1:0.40,minR6:0,minR3:-0.05,maxFromHigh:-0.2,minDrawdown6m:-0.35,minUpMonths:7,minBars:253};

const mean=(a:number[])=>a.reduce((s,x)=>s+x,0)/a.length;
export function trendFit(closes:readonly number[]){
 const n=closes.length;if(n<3)return 0;const y=closes.map(Math.log),xm=(n-1)/2,ym=mean(y);
 let sxy=0,sxx=0,syy=0;for(let i=0;i<n;i++){const dx=i-xm,dy=y[i]-ym;sxy+=dx*dy;sxx+=dx*dx;syy+=dy*dy;}
 return syy&&sxx?Math.sign(sxy)*(sxy*sxy)/(sxx*syy):0;
}

/** Metrics from split-adjusted daily bars, oldest first. Null when there is not enough history. */
/** Share of the 12-month (log) gain made by the single best day; above 0.4 = "one-day jump" (news-driven). */
export const JUMP_SHARE_LIMIT=0.4;
export function jumpShare(closes:readonly number[]){
 const c=closes.slice(-253);if(c.length<253)return null;
 const total=Math.log(c[c.length-1]/c[0]);if(!(total>0))return null;
 let best=0;for(let i=1;i<c.length;i++)best=Math.max(best,Math.log(c[i]/c[i-1]));
 return best/total;
}
export function momentumMetrics(bars:readonly DailyBar[]){
 const ok=bars.slice(-253);
 if(ok.some(b=>![b.c,b.h,b.l].every(Number.isFinite)||b.l<=0||b.c<b.l||b.c>b.h))return null;
 if(ok.length<momentumRules.minBars)return null;
 const c=ok.map(b=>b.c),n=c.length,last=c[n-1];
 const back=(k:number)=>c[n-1-k];
 const r12_1=back(21)/back(252)-1,r6=last/back(126)-1,r3=last/back(63)-1,r1=last/back(21)-1;
 const sma=(k:number,end=n)=>mean(c.slice(Math.max(0,end-k),end));
 const sma50=sma(50),sma200=sma(200),sma200Before=sma(200,n-20);
 const aboveTrend=last>sma50&&sma50>sma200&&sma200>sma200Before;
 const year=ok.slice(-252),high=Math.max(...year.map(b=>b.h)),fromHigh=last/high-1;
 let peak=0,dd=0;for(const x of c.slice(-126)){peak=Math.max(peak,x);dd=Math.min(dd,x/peak-1);}
 let upMonths=0;for(let m=0;m<12;m++){const end=n-1-21*m,start=end-21;if(start<0)break;if(c[end]>c[start])upMonths++;}
 const rets=c.slice(-127).map((x,i,a)=>i?Math.log(x/a[i-1]):0).slice(1),mu=mean(rets);
 const volatility=Math.sqrt(mean(rets.map(r=>(r-mu)**2)))*Math.sqrt(252);
 const smoothness=trendFit(c.slice(-252));
 const weekly=c.slice(-252).filter((_,i,a)=>(a.length-1-i)%5===0);
 return {r12:last/back(252)-1,r12_1,r6,r3,r1,fromHigh,drawdown6m:dd,upMonths,smoothness,volatility,aboveTrend,sparkline:weekly,jumpShare:jumpShare(c)};
}

export type Metrics=NonNullable<ReturnType<typeof momentumMetrics>>;
export function passesMomentum(m:Metrics,price:number,quality:MomentumQuality,r=momentumRules){
 return price>=r.minPrice&&m.r12_1>=r.minR12_1&&m.r6>r.minR6&&m.r3>r.minR3&&m.aboveTrend&&m.fromHigh>=r.maxFromHigh&&m.drawdown6m>=r.minDrawdown6m&&m.upMonths>=r.minUpMonths&&quality.profitable!==false;
}

/** 0–100 score among the stocks that passed: average percentile of risk-adjusted 12-1 return,
 * 6-month return, smoothness of the 1-year trend and closeness to the 52-week high. */
export function scoreLeaders<T extends {m:Metrics}>(rows:T[]):(T&{score:number})[]{
 if(!rows.length)return [];
 const pct=(vals:number[])=>{const sorted=[...vals].sort((a,b)=>a-b);return vals.map(v=>rows.length===1?1:sorted.indexOf(v)/(rows.length-1));};
 const a=pct(rows.map(r=>r.m.r12_1/Math.max(r.m.volatility,0.05))),b=pct(rows.map(r=>r.m.r6)),c=pct(rows.map(r=>r.m.smoothness)),d=pct(rows.map(r=>r.m.fromHigh));
 return rows.map((r,i)=>({...r,score:Math.round(100*(0.35*a[i]+0.25*b[i]+0.25*c[i]+0.15*d[i]))}));
}

/** Universe from the completed-session listings: common stocks with a real price and real trading. */
export function momentumUniverse<T extends {symbol:string;name:string;etf?:boolean;session?:{close:number;volume:number}}>(rows:readonly T[]):T[]{
 return rows.filter(r=>!r.etf&&r.session&&r.session.close>=momentumRules.minPrice&&r.session.close*r.session.volume>=momentumRules.minDollarVolume
  &&/^[A-Z]{1,5}(\.[A-Z])?$/.test(r.symbol)&&!/\b(warrants?|rights?|units?|notes?|preferred|debentures?|acquisition corp)\b/i.test(r.name));
}
