import type {PerformanceEvidence} from "./types";
/** Fixed price-only rule, never a retrospective composite score. */
export function priceReplay(asset:PerformanceEvidence,benchmark:PerformanceEvidence){
 const unavailable={symbol:asset.symbol,source:"Alpaca IEX daily",status:"unavailable" as const,signals:0,meanExcess:null,meanReturn:null,meanBenchmark:null,from:null,to:null};
 const valid=(p:PerformanceEvidence)=>p.source==="Alpaca IEX daily"&&p.adjustmentMethod==="split"&&p.status==="ok"&&p.points.length>=85&&p.points.length<=280&&p.points.every((x,i)=>/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&Number.isFinite(x.close)&&x.close>0&&(i===0||x.date>p.points[i-1].date));
 if(!valid(asset)||!valid(benchmark)||benchmark.symbol!=="SPY"||asset.asOf!==benchmark.asOf||asset.symbol==="SPY")return unavailable;
 const byDate=new Map(asset.points.map(p=>[p.date,p.close]));
 const b=benchmark.points;
 const outcomes:{ret:number;bench:number;from:string;to:string}[]=[];
 // 63-session relative return and 50-session moving average signal. Entry
 // occurs at the next close; non-overlapping 20-session holding windows.
 for(let i=63;i+21<b.length;i++){
  const days=b.slice(i-63,i+22);
  const prices=days.map(p=>byDate.get(p.date));
  if(prices.some(p=>p===undefined)||days.some((p,j)=>j>0&&Date.parse(p.date)-Date.parse(days[j-1].date)>4*86400000))continue;
  const x=prices as number[];
  const close=x[63],ma=x.slice(14,64).reduce((sum,n)=>sum+n,0)/50;
  if(close<=ma||close/x[0]<=b[i].close/b[i-63].close)continue;
  const ret=(x[84]/x[64]-1)*100,bench=(b[i+21].close/b[i+1].close-1)*100;
  if(!Number.isFinite(ret)||!Number.isFinite(bench))continue;
  outcomes.push({ret,bench,from:b[i+1].date,to:b[i+21].date});
  i+=21;
 }
 const n=outcomes.length;
 if(!n)return {...unavailable,status:"no-signals" as const};
 const meanReturn=outcomes.reduce((s,x)=>s+x.ret,0)/n,meanBenchmark=outcomes.reduce((s,x)=>s+x.bench,0)/n;
 return {...unavailable,status:"descriptive" as const,signals:n,meanReturn,meanBenchmark,meanExcess:meanReturn-meanBenchmark,from:outcomes[0].from,to:outcomes.at(-1)!.to};
}
