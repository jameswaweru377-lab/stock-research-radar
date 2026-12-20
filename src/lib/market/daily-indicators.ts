import {sma,ema,rsi,macd} from "./chart-tools";
import type {ChartBar} from "./chart-intervals";
export type DailyIndicator={name:string;value:number|null;interpretation:string;unit:"USD"|"index"|"%"|"ratio";};
export function dailyIndicators(input:readonly ChartBar[]):DailyIndicator[]{
 const valid=input.every((b,i)=>[b.open,b.high,b.low,b.close].every(x=>Number.isFinite(x)&&x>0)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&(!i||b.timestamp>input[i-1].timestamp));
 const bars=valid?input:[],values=bars.map(b=>b.close),last=values.at(-1);
 const get=(v:(number|null)[])=>v.at(-1)??null;
 const average=(name:string,value:number|null):DailyIndicator=>({name,value,unit:"USD",interpretation:value===null||last===undefined?"Insufficient history":last>value?"Price above average":last<value?"Price below average":"Price at average"});
 const strength=get(rsi(values)),m=macd(values),line=get(m.line),signal=get(m.signal),hist=get(m.histogram);
 let atr:number|null=null,plus=0,minus=0,trSum=0,adx:number|null=null,dxSum=0,dxCount=0;
 for(let i=1;i<bars.length;i++){
  const a=bars[i-1],b=bars[i],tr=Math.max(b.high-b.low,Math.abs(b.high-a.close),Math.abs(b.low-a.close));
  const up=b.high-a.high,down=a.low-b.low,p=up>down&&up>0?up:0,n=down>up&&down>0?down:0;
  if(i<=14){trSum+=tr;plus+=p;minus+=n;}else{trSum=trSum-trSum/14+tr;plus=plus-plus/14+p;minus=minus-minus/14+n;}
  if(i<14)continue;
  atr=trSum/14;
  const sum=plus+minus,dx=sum===0?0:100*Math.abs(plus-minus)/sum;
  if(dxCount<14){dxSum+=dx;dxCount++;if(dxCount===14)adx=dxSum/14;}else adx=(adx!*13+dx)/14;
 }
 const plain=(name:string,value:number|null,unit:DailyIndicator["unit"],interpretation:string):DailyIndicator=>({name,value,unit,interpretation:value===null?"Insufficient history":interpretation});
 const priorVolumes=bars.slice(-21,-1).map(b=>b.volume),averageVolume=priorVolumes.length===20&&priorVolumes.every(v=>Number.isFinite(v)&&v>=0)?priorVolumes.reduce((a,b)=>a+b,0)/20:null;
 const latestVolume=bars.at(-1)?.volume,relativeVolume=averageVolume!==null&&averageVolume>0&&latestVolume!==undefined&&Number.isFinite(latestVolume)&&latestVolume>=0?latestVolume/averageVolume:null;
 return [...[5,10,20,50,200].map(n=>average("SMA "+n,get(sma(values,n)))),average("EMA 20",get(ema(values,20))),
 plain("RSI (14)",strength,"index",strength===null?"":strength>=70?"Overbought region":strength<=30?"Oversold region":"Neutral region"),
 plain("MACD (12,26)",line,"USD",line===null?"":line>0?"Fast EMA above slow EMA":line<0?"Fast EMA below slow EMA":"EMAs equal"),
 plain("MACD signal (9)",signal,"USD","Smoothed MACD"),
 plain("MACD histogram",hist,"USD",hist===null?"":hist>0?"MACD above signal":hist<0?"MACD below signal":"MACD at signal"),
 plain("ADX (14)",adx,"index",adx===null?"":adx>=25?"Stronger trend (not direction)":"Weaker trend"),
 plain("ATR (14)",atr,"USD","Average true range; not direction"),
 plain("ATR %",atr!==null&&last!==undefined?100*atr/last:null,"%","True range relative to last close"),
 plain("Relative volume (20d)",relativeVolume,"ratio",relativeVolume===null?"":relativeVolume>=1.5?"Elevated versus the prior 20 completed sessions":relativeVolume<=0.7?"Below average versus the prior 20 completed sessions":"Near its prior 20-session average")];
}
