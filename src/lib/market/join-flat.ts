import type {ChartBar} from "./chart-intervals";

/** How much of the recent price range a candle body must cover to be readable. */
const BODY=.02,LOOKBACK=60;
const join=(a:ChartBar,b:ChartBar):ChartBar=>({timestamp:a.timestamp,open:a.open,high:Math.max(a.high,b.high),low:Math.min(a.low,b.low),close:b.close,volume:a.volume+b.volume,through:b.through??b.timestamp});

/** Joins a candle whose open and close are almost the same with the ones after it, until its body can be seen.
 * Prices are never changed: a joined candle is what a longer candle over the same minutes would be, and `through` says where it ends.
 * `apart` keeps two neighbours in separate candles (the opening bell). `group[i]` is the joined candle that holds raw bar i. */
export function joinFlat(raw:readonly ChartBar[],apart:(a:ChartBar,b:ChartBar)=>boolean=()=>false){
 const bars:ChartBar[]=[],group:number[]=[];
 // Each bar is judged against the closes up to it, so finished candles do not regroup when a new one arrives.
 const minBody=(i:number)=>{let low=Infinity,high=-Infinity;for(let k=Math.max(0,i-LOOKBACK+1),end=Math.min(raw.length,Math.max(i+1,LOOKBACK));k<end;k++){const c=raw[k].close;if(c<low)low=c;if(c>high)high=c;}return Math.max((high-low)*BODY,raw[i].close*1e-5);};
 let now:ChartBar|null=null,members:number[]=[];
 const close=()=>{if(!now)return;bars.push(now);for(const i of members)group[i]=bars.length-1;now=null;members=[];};
 const closeFlat=()=>{
  const previous=bars.at(-1);
  if(now&&previous&&!apart(previous,now)){bars[bars.length-1]=join(previous,now);for(const i of members)group[i]=bars.length-1;now=null;members=[];}
  else close();
 };
 raw.forEach((bar,i)=>{
  if(now&&apart(now,bar))closeFlat();
  now=now?join(now,bar):bar;members.push(i);
  if(Math.abs(now.close-now.open)>=minBody(i))close();
 });
 closeFlat();
 return {bars,group};
}
