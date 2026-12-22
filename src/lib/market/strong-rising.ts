/** "Strong and rising": stocks up on every timeframe (1, 3, 6 and 12 months), above their 200-day average and
 * near their 1-year high, whose business is growing (profitable, revenue up at least 10%, profit up on a year
 * earlier). Pre-registered and tested in docs/STRONG_AND_RISING_PREREGISTRATION.md (monthly closes there; daily
 * bars here: 1 month = 21 sessions, 3 = 63, 6 = 126, 12 = 252). Companies worth under $300M that pass go on a
 * separate watch list, never in the main list. */
import type {DailyBar,MomentumQuality} from "./momentum-leaders";

export const strongRisingRules={minR1:0,minR3:0,minR6:0.10,minR12:0.25,maxFromHigh:-0.15,minRevenueGrowth:0.10,minCap:300e6,minBars:253};
const GROWTH_CAP=10;

export type StrongRisingMetrics={last:number;r1:number;r3:number;r6:number;r12:number;sma200:number;yearHigh:number;fromHigh:number;biggestDrop:number;sparkline:number[]};
export type StrongRisingRow={symbol:string;name:string;sector:string|null;price:number;change1d:number|null;marketCap:number;
 r1:number;r3:number;r6:number;r12:number;fromHigh:number;biggestDrop:number;revenueGrowth:number;profitGrowth:number;sparkline:number[];score:number};
export type StrongRisingCandidate=Omit<StrongRisingRow,"score">;
export type StrongRisingFile={version:1;session:string;generatedAt:string;evaluated:number;passed:number;source:string;rows:StrongRisingRow[];tiny:StrongRisingRow[]};

const mean=(a:number[])=>a.reduce((s,x)=>s+x,0)/a.length;

/** From split-adjusted daily bars, oldest first. Null when there is under a year of history. */
export function strongRisingMetrics(bars:readonly DailyBar[]):StrongRisingMetrics|null{
 const c=bars.filter(b=>b.c>0).map(b=>b.c),n=c.length;
 if(n<strongRisingRules.minBars)return null;
 const last=c[n-1],back=(k:number)=>c[n-1-k],year=c.slice(-252);
 const yearHigh=Math.max(...year);
 let peak=0,drop=0;for(const x of year){peak=Math.max(peak,x);drop=Math.min(drop,x/peak-1);}
 return {last,r1:last/back(21)-1,r3:last/back(63)-1,r6:last/back(126)-1,r12:last/back(252)-1,sma200:mean(c.slice(-200)),yearHigh,fromHigh:last/yearHigh-1,
  biggestDrop:drop,sparkline:year.filter((_,i,a)=>(a.length-1-i)%5===0).map(x=>Math.round(x*100)/100)};
}

/** Profit change on a year earlier, capped at ±10x; null when either figure is missing. */
export function profitGrowth(now:number|null|undefined,before:number|null|undefined){
 if(now==null||before==null||!Number.isFinite(now)||!Number.isFinite(before))return null;
 if(before<=0)return now>before?GROWTH_CAP:-GROWTH_CAP;
 return Math.max(-GROWTH_CAP,Math.min(GROWTH_CAP,(now-before)/before));
}

export function isRisingEverywhere(m:StrongRisingMetrics|null,r=strongRisingRules){
 return !!m&&m.r1>r.minR1&&m.r3>r.minR3&&m.r6>=r.minR6&&m.r12>=r.minR12&&m.last>m.sma200&&m.fromHigh>=r.maxFromHigh;
}

export function isGrowingBusiness(q:MomentumQuality,r=strongRisingRules){
 const ni=q.netIncomeTtm,prev=q.netIncomePrevTtm;
 return ni!=null&&ni>0&&prev!=null&&ni>prev&&q.revenueGrowth!=null&&q.revenueGrowth>=r.minRevenueGrowth;
}

/** "main", "tiny" (passes but worth under $300M) or null. Market value must be known. */
export function classifyStrongRising(m:StrongRisingMetrics|null,q:MomentumQuality,marketCap:number|null|undefined,r=strongRisingRules):"main"|"tiny"|null{
 if(marketCap==null||!Number.isFinite(marketCap)||!isRisingEverywhere(m,r)||!isGrowingBusiness(q,r))return null;
 return marketCap>=r.minCap?"main":"tiny";
}

/** Best first, with a 0–100 score: average rank of the 3-, 6- and 12-month gains, revenue growth and profit growth. */
export function orderStrongRising(rows:StrongRisingCandidate[]):StrongRisingRow[]{
 if(rows.length<2)return rows.map(r=>({...r,score:100}));
 const rank=(vals:number[])=>{const sorted=[...vals].sort((a,b)=>a-b);return vals.map(v=>{const lo=sorted.indexOf(v),hi=sorted.lastIndexOf(v);return lo+hi;});};
 const parts=[rank(rows.map(r=>r.r3)),rank(rows.map(r=>r.r6)),rank(rows.map(r=>r.r12)),rank(rows.map(r=>r.revenueGrowth)),rank(rows.map(r=>r.profitGrowth))];
 // Compare integer sums of doubled ranks: the denominator is shared. This
 // distinguishes display-score collisions without introducing floating-point ties.
 return rows.map((r,i)=>({r,total:parts.reduce((sum,p)=>sum+p[i],0)}))
  .sort((a,b)=>b.total-a.total||(a.r.symbol<b.r.symbol?-1:a.r.symbol>b.r.symbol?1:0))
  .map(({r,total})=>({...r,score:Math.round(100*total/(2*parts.length*(rows.length-1)))}));
}

/** Plain words for why a stock is listed. */
export function strongRisingReason(r:Pick<StrongRisingRow,"r12"|"revenueGrowth"|"profitGrowth">){
 const pct=(x:number)=>Math.round(x*100)+"%";
 const profit=r.profitGrowth>=GROWTH_CAP?"profit turned positive or jumped":"profit up "+pct(r.profitGrowth);
 return "Up "+pct(r.r12)+" in a year, latest quarter sales up "+pct(r.revenueGrowth)+" on a year earlier, "+profit;
}

/** Shown under the list: what the test found, including the risk. */
export const strongRisingNote="Tested on 10 years of past prices after trading costs: the top 20 gained 81% in 2022–25 against 52% for the S&P 500, "
 +"but over Dec 2025 – Oct 2026 it gained 6% against 8% and at one point was down 33%. A list to browse for ideas, not a buy signal; "
 +"stocks that have risen fast can fall fast. In 2017–2021 it lagged the S&P 500, and neither edge is statistically sure.";
