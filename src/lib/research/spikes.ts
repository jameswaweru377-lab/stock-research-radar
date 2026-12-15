/**
 * Small-stock one-day jumps (docs/SMALL_STOCK_SPIKES_PREREGISTRATION.md). Pure functions, used by
 * scripts/research-spikes.mjs and tested in spikes.test.ts.
 */
export type Bar={t:string;o:number;h:number;l:number;c:number;v:number};
export const SPIKE_RULES={minJump:0.20,minPrevClose:1,minDollars:1_000_000,maxAvgDollars20:25_000_000,history:21,maxGapDays:5};

export type SpikeEvent={symbol:string;day:string;jump:number;prevClose:number;close:number;dollars:number;avgDollars20:number;
 drop20:number|null;r1:number|null;r5:number|null;r20:number|null;open1:number|null;open5:number|null;cost:number};
export type Baseline=Map<string,{n:number;r1:number;r5:number;r20:number;n5:number;n20:number}>;

const dayMs=86400000;
const gapDays=(a:string,b:string)=>(Date.parse(b.slice(0,10))-Date.parse(a.slice(0,10)))/dayMs;

/** One-way cost from the trading-costs test, by traded value, plus 0.10% broker/currency. */
export function oneWayCost(dollars:number){
 const spread=dollars>=100e6?0.0005:dollars>=20e6?0.0015:dollars>=5e6?0.0030:0.0060;
 return spread+0.0010;
}

/** Return from bar i's close (or bar i+1's open) to k bars later, or null when the chain has a gap > maxGapDays. */
function forward(bars:readonly Bar[],i:number,k:number,fromOpen=false,maxGap=SPIKE_RULES.maxGapDays):number|null{
 const j=i+k;if(j>=bars.length)return null;
 for(let x=i+1;x<=j;x++)if(gapDays(bars[x-1].t,bars[x].t)>maxGap)return null;
 const base=fromOpen?bars[i+1].o:bars[i].c;
 return base>0&&bars[j].c>0?bars[j].c/base-1:null;
}

/** Jump events for one symbol, and its contribution to the per-day baseline (eligible days that are not jumps). */
export function scanSymbol(symbol:string,bars:readonly Bar[],baseline:Baseline,rules=SPIKE_RULES):SpikeEvent[]{
 const out:SpikeEvent[]=[];
 const dollars=bars.map(b=>b.c*b.v);
 let rolling=0;
 for(let i=0;i<bars.length;i++){
  if(i>=rules.history){
   rolling=0;for(let k=i-20;k<i;k++)rolling+=dollars[k];
   const avg=rolling/20,prev=bars[i-1],bar=bars[i];
   const contiguous=gapDays(prev.t,bar.t)<=rules.maxGapDays;
   if(contiguous&&prev.c>=rules.minPrevClose&&avg<rules.maxAvgDollars20&&avg>0&&bar.c>0){
    const jump=bar.c/prev.c-1;
    const isEvent=jump>=rules.minJump&&dollars[i]>=rules.minDollars;
    const r1=forward(bars,i,1),r5=forward(bars,i,5),r20=forward(bars,i,20);
    if(isEvent){
     const back=bars[i-21],drop20=back&&back.c>0&&gapDays(back.t,prev.t)<=40?prev.c/back.c-1:null;
     out.push({symbol,day:bar.t.slice(0,10),jump,prevClose:prev.c,close:bar.c,dollars:dollars[i],avgDollars20:avg,drop20,
      r1,r5,r20,open1:i+1<bars.length?forward(bars,i,1,true):null,open5:i+1<bars.length?forward(bars,i,5,true):null,cost:2*oneWayCost(dollars[i])});
    }else if(r1!==null){
     const d=bar.t.slice(0,10),cur=baseline.get(d)??{n:0,r1:0,r5:0,r20:0,n5:0,n20:0};
     cur.n++;cur.r1+=r1;if(r5!==null){cur.n5++;cur.r5+=r5;}if(r20!==null){cur.n20++;cur.r20+=r20;}
     baseline.set(d,cur);
    }
   }
  }
 }
 return out;
}

const meanOf=(xs:readonly number[])=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
/** Mean and Newey-West t over a daily series (Bartlett, lag 4·(n/100)^(2/9)). */
export function meanT(xs:readonly number[]){
 const n=xs.length;if(n<3)return {n,mean:meanOf(xs),t:null as number|null};
 const m=meanOf(xs)!,lags=Math.floor(4*Math.pow(n/100,2/9)),d=xs.map(v=>v-m);
 let v=d.reduce((a,b)=>a+b*b,0)/n;
 for(let k=1;k<=Math.min(lags,n-1);k++){let c=0;for(let i=k;i<n;i++)c+=d[i]*d[i-k];v+=2*(1-k/(lags+1))*c/n;}
 const se=Math.sqrt(Math.max(v,0)/n);
 return {n,mean:m,t:se?m/se:null};
}

/** Per-period summary: events averaged within a day first, then across days. */
export function summarize(events:readonly SpikeEvent[],baseline:Baseline,from:string,to:string){
 const rows=events.filter(e=>e.day>=from&&e.day<=to);
 const byDay=new Map<string,SpikeEvent[]>();for(const e of rows){const l=byDay.get(e.day)??[];l.push(e);byDay.set(e.day,l);}
 const series=(pick:(e:SpikeEvent,b:{n:number;r1:number;r5:number;r20:number;n5:number;n20:number}|undefined)=>number|null)=>{
  const out:number[]=[];
  for(const [day,list] of [...byDay.entries()].sort()){
   const b=baseline.get(day),vals=list.map(e=>pick(e,b)).filter((x):x is number=>x!==null&&Number.isFinite(x));
   if(vals.length)out.push(meanOf(vals)!);
  }
  return out;
 };
 const base1=(b?:{n:number;r1:number})=>b&&b.n?b.r1/b.n:null;
 const base5=(b?:{n5:number;r5:number})=>b&&b.n5?b.r5/b.n5:null;
 const base20=(b?:{n20:number;r20:number})=>b&&b.n20?b.r20/b.n20:null;
 const ex=(r:number|null,b:number|null)=>r===null||b===null?null:r-b;
 const raw1=rows.map(e=>e.r1).filter((x):x is number=>x!==null);
 return {events:rows.length,days:byDay.size,missingNext:rows.filter(e=>e.r1===null).length,
  meanJump:meanOf(rows.map(e=>e.jump)),
  r1:meanT(series(e=>e.r1)),r1Excess:meanT(series((e,b)=>ex(e.r1,base1(b)))),r1ExcessNet:meanT(series((e,b)=>{const x=ex(e.r1,base1(b));return x===null?null:x-e.cost;})),
  r5Excess:meanT(series((e,b)=>ex(e.r5,base5(b)))),r20Excess:meanT(series((e,b)=>ex(e.r20,base20(b)))),
  open1Excess:meanT(series((e,b)=>ex(e.open1,base1(b)))),open5Excess:meanT(series((e,b)=>ex(e.open5,base5(b)))),
  shareDownNextDay:raw1.length?raw1.filter(x=>x<0).length/raw1.length:null,
  medianR1:raw1.length?[...raw1].sort((a,b)=>a-b)[Math.floor(raw1.length/2)]:null,
  meanCost:meanOf(rows.map(e=>e.cost))};
}

export type Verdict="Keeps rising"|"Falls back"|"No reliable pattern";
export function verdict(test:ReturnType<typeof summarize>,forwardPeriod:ReturnType<typeof summarize>):Verdict{
 const tn=test.r1ExcessNet,tg=test.r1Excess,f=forwardPeriod.r1Excess,fn=forwardPeriod.r1ExcessNet;
 if(tn.mean!==null&&tn.mean>0&&(tn.t??0)>=2&&fn.mean!==null&&fn.mean>0)return "Keeps rising";
 if(tg.mean!==null&&tg.mean<0&&(tg.t??0)<=-2&&f.mean!==null&&f.mean<0)return "Falls back";
 return "No reliable pattern";
}
