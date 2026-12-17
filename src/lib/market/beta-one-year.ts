import type {DailyBar} from "./momentum-leaders";

export type BetaFile={version:1;session:string;generatedAt:string;source:string;bySymbol:Record<string,number>};

/** Beta against the S&P 500 (SPY) from up to 252 daily price returns on the days
 * both traded. Each return spans two consecutive shared days, so a gap in either
 * series is one longer return, not a mismatched pair. Fewer than 200 returns: null. */
export function betaOneYear(stock:readonly DailyBar[],spyByDay:ReadonlyMap<string,number>):number|null{
 const pairs:[number,number][]=[];
 for(const bar of stock){const spy=spyByDay.get(bar.t.slice(0,10));if(spy!==undefined&&bar.c>0&&spy>0)pairs.push([bar.c,spy]);}
 const x:number[]=[],y:number[]=[];
 for(let i=Math.max(1,pairs.length-252);i<pairs.length;i++){y.push(pairs[i][0]/pairs[i-1][0]-1);x.push(pairs[i][1]/pairs[i-1][1]-1);}
 if(x.length<200)return null;
 const mean=(v:number[])=>v.reduce((s,n)=>s+n,0)/v.length,mx=mean(x),my=mean(y);
 let cov=0,variance=0;for(let i=0;i<x.length;i++){cov+=(x[i]-mx)*(y[i]-my);variance+=(x[i]-mx)**2;}
 const beta=variance>0?cov/variance:NaN;
 return Number.isFinite(beta)?Math.round(beta*100)/100:null;
}
