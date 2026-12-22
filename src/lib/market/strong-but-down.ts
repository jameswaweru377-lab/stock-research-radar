/** Strong but down: big, profitable, growing companies whose share price is well below
 * its high of the past year and below its 200-day average. A research list, not a buy
 * signal: a falling price can keep falling, and nothing here predicts where it goes next. */
import type {DailyBar,MomentumQuality} from "./momentum-leaders";

export const strongButDownRules={minMarketCap:10_000_000_000,minDrop:0.15,maxDrop:0.60,minBars:200,minRevenueGrowth:0};
export type Swings="calm"|"medium"|"big";
export type StrongButDownRow={
 symbol:string;name:string;sector:string|null;price:number;change1d:number|null;marketCap:number;
 yearHigh:number;fromHigh:number;sma200:number;volatility:number;swings:Swings;
 rankedScore:number;quality:MomentumQuality;sparkline:number[];
};
export type StrongButDownFile={version:1;session:string;generatedAt:string;evaluated:number;passed:number;source:string;rankedAsOf:string|null;rows:StrongButDownRow[]};

const mean=(xs:readonly number[])=>xs.reduce((s,x)=>s+x,0)/xs.length;

/** Price facts from one year of split-adjusted daily bars. Null when there are too few bars. */
export function dipMetrics(bars:readonly DailyBar[]){
 const ok=bars.filter(b=>b.c>0&&b.h>0&&b.l>0);
 if(ok.length<strongButDownRules.minBars)return null;
 const c=ok.map(b=>b.c),last=c[c.length-1];
 const yearHigh=Math.max(...ok.slice(-252).map(b=>b.h)),sma200=mean(c.slice(-200));
 const rets=c.slice(-127).map((x,i,a)=>i?Math.log(x/a[i-1]):0).slice(1),mu=mean(rets);
 const volatility=Math.sqrt(mean(rets.map(r=>(r-mu)**2)))*Math.sqrt(252);
 const sparkline=c.slice(-252).filter((_,i,a)=>(a.length-1-i)%5===0);
 return {last,yearHigh,fromHigh:last/yearHigh-1,sma200,volatility,sparkline};
}
export type DipMetrics=NonNullable<ReturnType<typeof dipMetrics>>;

/** Yearly price swings in plain words: under 30% calm, under 50% medium, otherwise big. */
export const swingsOf=(volatility:number):Swings=>volatility<0.30?"calm":volatility<0.50?"medium":"big";

/** Strong: worth $10B+, profitable over the last 4 quarters, sales not shrinking, scored on Ranked.
 * Down: 15% to 60% below the 1-year high and below the 200-day average. */
export function isStrong(marketCap:number|null|undefined,quality:MomentumQuality,rankedScore:number|null|undefined,r=strongButDownRules){
 return marketCap!=null&&Number.isFinite(marketCap)&&marketCap>=r.minMarketCap
  &&quality.profitable===true&&quality.revenueGrowth!=null&&quality.revenueGrowth>=r.minRevenueGrowth
  &&rankedScore!=null&&Number.isFinite(rankedScore);
}
export function passesStrongButDown(m:DipMetrics,marketCap:number|null|undefined,quality:MomentumQuality,rankedScore:number|null|undefined,r=strongButDownRules){
 return isStrong(marketCap,quality,rankedScore,r)&&m.fromHigh<=-r.minDrop&&m.fromHigh>=-r.maxDrop&&m.last<m.sma200;
}
/** Every company that passes the Strong test, however far it is from its high. Used for the same-day fall view and alert. */
/** How far a Strong company fell over the last 2, 5 or 21 sessions (about a month), from split-adjusted daily closes. Null when too few bars. */
export const strongWindows=[{key:"d2",label:"2 days",sessions:2,minFall:0.03},{key:"d5",label:"5 days",sessions:5,minFall:0.05},{key:"m1",label:"1 month",sessions:21,minFall:0.10}] as const;
export type StrongWindowKey=typeof strongWindows[number]["key"];
export type StrongWindowRow={symbol:string;name:string;price:number;marketCap:number;swings:Swings|null;revenueGrowth:number|null}&Record<StrongWindowKey,number|null>;
export function windowReturns(closes:readonly number[]):Record<StrongWindowKey,number|null>{
 const last=closes.at(-1),out={d2:null,d5:null,m1:null} as Record<StrongWindowKey,number|null>;
 if(!last||!(last>0))return out;
 for(const w of strongWindows){const before=closes.at(-1-w.sessions);if(before!==undefined&&before>0)out[w.key]=last/before-1;}
 return out;
}
/** The biggest falls among Strong companies for one window; nothing below that window's minimum fall. */
export function windowFalls(rows:readonly StrongWindowRow[],key:StrongWindowKey,limit=5){
 const min=strongWindows.find(w=>w.key===key)!.minFall;
 return rows.filter(r=>r[key]!==null&&r[key]!<=-min).sort((a,b)=>a[key]!-b[key]!||a.symbol.localeCompare(b.symbol)).slice(0,limit);
}
/** A Strong company's move over the last full session. */
export type StrongDayRow={symbol:string;name:string;price:number;percentChange:number};
/** The five biggest risers and the five biggest fallers among Strong companies. */
export const strongDay=(rows:readonly StrongDayRow[],limit=5)=>({
 up:rows.filter(r=>r.percentChange>0).sort((a,b)=>b.percentChange-a.percentChange||a.symbol.localeCompare(b.symbol)).slice(0,limit),
 down:rows.filter(r=>r.percentChange<0).sort((a,b)=>a.percentChange-b.percentChange||a.symbol.localeCompare(b.symbol)).slice(0,limit)});
export type StrongSetFile={version:1;session:string;generatedAt:string;symbols:string[];rows?:StrongWindowRow[];day?:ReturnType<typeof strongDay>};
export const strongFallPct=5;

/** Best Ranked score first; ties go to the bigger drop. */
export const orderStrongButDown=(rows:StrongButDownRow[])=>[...rows].sort((a,b)=>b.rankedScore-a.rankedScore||a.fromHigh-b.fromHigh||a.symbol.localeCompare(b.symbol));

const money=(n:number)=>"$"+new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:1}).format(n);
const swingWords:Record<Swings,string>={calm:"calm price swings",medium:"medium price swings",big:"big price swings"};
/** One plain line on why the stock is listed, using only the figures we hold. */
export function strongButDownReason(r:Pick<StrongButDownRow,"fromHigh"|"quality"|"marketCap"|"swings">){
 const growth=r.quality.revenueGrowth;
 return [Math.round(-r.fromHigh*100)+"% below its 1-year high","profitable",growth==null?null:"latest quarter sales up "+Math.round(growth*100)+"% on a year earlier","worth "+money(r.marketCap),swingWords[r.swings]].filter(Boolean).join(" · ");
}
/** One plain line for the window view, using only figures we hold. */
export function strongWindowReason(r:StrongWindowRow,key:StrongWindowKey){
 const growth=r.revenueGrowth,label=strongWindows.find(w=>w.key===key)!.label;
 return [Math.round(-r[key]!*100)+"% down in "+label,"profitable",growth==null?null:"latest quarter sales up "+Math.round(growth*100)+"% on a year earlier","worth "+money(r.marketCap),r.swings?swingWords[r.swings]:null].filter(Boolean).join(" · ");
}
export const strongButDownNote="Strong companies trading below their recent high. Something to research, not a signal to buy: a falling price can keep falling.";
