import type {ChartBar} from "../lib/market/chart-intervals";
import type {ChartSettings} from "../lib/market/chart-layouts";
import type {Value} from "../lib/market/chart-tools";
import {sessionLineRuns} from "../lib/market/stock-chart-session";
import {momentumKind,momentumKinds,stepPath,volumeTop} from "../lib/market/chart-steps";
import {chartGlossaryExplanation} from "./copilot/glossary";

type Scale=(value:number)=>number;
type Tone=(bar:ChartBar)=>string;
type ChartSeriesProps={
 visual:ChartBar[];visible:ChartBar[];mode:ChartSettings["mode"];fastInterval:boolean;
 extended:(bar:ChartBar)=>boolean;tone:Tone;x:Scale;y:Scale;stairs:boolean;candleWidth:number;
 priceBottom:number;id:string;
};

export const compactCount=(n:number)=>new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:1,minimumFractionDigits:0}).format(n);
export const linePath=(values:Value[],start:number,end:number,x:(i:number)=>number,y:(v:number)=>number)=>{let drawing=false;return values.slice(start,end).map((v,i)=>{if(v===null){drawing=false;return "";}const point=(drawing?"L":"M")+x(i)+" "+y(v);drawing=true;return point;}).join(" ");};

/** OHLC and line/area rendering; uses the same separate visual and source bars as the parent. */
export function ChartPriceSeries({visual,visible,mode,fastInterval,extended,tone,x,y,stairs,candleWidth,priceBottom,id}:ChartSeriesProps){
 return <>
      {visual.map((b,i)=><g key={b.timestamp+(fastInterval?":"+i:"")} data-session={extended(b)?"extended":undefined}>
       {(mode==="candles"||mode==="heikin")&&<><line x1={x(i)} x2={x(i)} y1={y(b.high)} y2={y(b.low)} stroke={tone(b)} strokeWidth={stairs?Math.max(1,Math.min(8,candleWidth/5)):undefined} strokeLinecap={stairs?"round":undefined}/><rect x={x(i)-candleWidth/2} y={Math.min(y(b.open),y(b.close))} width={candleWidth} height={Math.max(stairs?2:1,Math.abs(y(b.open)-y(b.close)))} fill={tone(b)} rx={stairs?Math.min(5,candleWidth/4,Math.abs(y(b.open)-y(b.close))/2):".5"}/></>}
       {mode==="bars"&&<path d={`M${x(i)} ${y(b.high)} V${y(b.low)} M${x(i)-candleWidth/2} ${y(b.open)} H${x(i)} M${x(i)} ${y(b.close)} H${x(i)+candleWidth/2}`} stroke={tone(b)} fill="none"/>}
      </g>)}
      {(mode==="line"||mode==="area")&&sessionLineRuns(visible,extended).map(run=>{
       const points=visible.slice(run.start,run.end).map((b,i)=>x(i+run.start)+","+y(b.close)).join(" "),color=run.extended?"#8793a4":"var(--chart-line)";
       return <g key={run.start} data-session={run.extended?"extended":undefined}>{mode==="area"&&run.end-run.start>1&&<polygon points={x(run.start)+","+priceBottom+" "+points+" "+x(run.end-1)+","+priceBottom} fill={run.extended?"#8793a4":`url(#${id+"area"})`} opacity={run.extended?.14:1}/>}<polyline points={points} fill="none" stroke={color} strokeWidth="2"/>{run.end-run.start===1&&<circle cx={x(run.start)} cy={y(visible[run.start].close)} r="3" fill={color}/>}</g>;
      })}
 </>;
}

type MomentumPaneProps={
 visible:ChartBar[];histogram:Value[];rawHistogram:Value[];studyIndices:number[];studyStart:number;
 tall:boolean;stepsHeight:number;width:number;left:number;right:number;step:number;x:Scale;
};

export function ChartMomentumPane({visible,histogram,rawHistogram,studyIndices,studyStart,tall,stepsHeight,width,left,right,step,x}:MomentumPaneProps){
 const stepValues=visible.map((_,i)=>histogram[studyStart+i]??null);
 const stepHigh=Math.max(0,...stepValues.map(v=>v??0)),stepLow=Math.min(0,...stepValues.map(v=>v??0)),stepsTop=tall?52:26,stepsRoom=stepsHeight-stepsTop-(tall?12:6);
 const stepUnit=stepsRoom/(stepHigh-stepLow||1),stepFloor=stepsTop+stepHigh*stepUnit;
 return <>
      {<g data-pane="momentum"><rect x="0" y="0" width={width} height={stepsHeight} rx={tall?28:14} fill="var(--chart-pane)"/>
       {stepValues.map((v,i)=>{const rawIndex=studyIndices[studyStart+i]??-1,kind=rawIndex<0?null:momentumKind(rawHistogram,rawIndex);if(v===null||kind===null)return null;const w=Math.max(1,step-Math.min(2,step*.2)),sx=x(i)-w/2,edge=stepFloor-v*stepUnit,outer=Math.abs(edge-stepFloor)<3?stepFloor+(v<0?3:-3):edge,color=momentumKinds[kind][2],tread=tall?7:4;return <g key={visible[i].timestamp+":"+i} data-momentum={kind}><path d={stepPath(sx,w,outer,stepFloor)} fill={color} fillOpacity=".5"/><rect x={sx} y={v>=0?Math.min(outer,stepFloor-tread):Math.max(outer-tread,stepFloor)} width={w} height={tread} rx={Math.min(tread,w)/2} fill={color}/></g>;})}
       <line x1={left} x2={right} y1={stepFloor} y2={stepFloor} stroke="var(--chart-axis-color)" strokeWidth={tall?2:1}/>{stepValues.every(v=>v===null)&&<text x={width/2} y={stepsHeight/2+10} textAnchor="middle" className="radar-chart-axis">Momentum needs 34 finished candles</text>}</g>}
 </>;
}

type VolumePaneProps={
 visible:ChartBar[];stairs:boolean;volumeVisible:boolean;volumePane:number;priceBottom:number;
 volumeBottom:number;lateAt:number;tall:boolean;width:number;height:number;left:number;right:number;
 rsiOn:boolean;macdOn:boolean;id:string;step:number;candleWidth:number;fastInterval:boolean;x:Scale;tone:Tone;
};

export function ChartVolumePane({visible,stairs,volumeVisible,volumePane,priceBottom,volumeBottom,lateAt,tall,width,height,left,right,rsiOn,macdOn,id,step,candleWidth,fastInterval,x,tone}:VolumePaneProps){
 const maxVol=stairs?volumeTop(visible.map(b=>b.volume)):Math.max(1e-12,...visible.map(b=>b.volume)),volumeHeight=Math.max(1,stairs?volumePane-(tall?68:30):volumeBottom-priceBottom-20);
 return <>
      {volumePane>0&&<g data-pane="volume"><rect x="0" y={priceBottom+(tall?10:4)} width={width} height={height-priceBottom-(tall?10:4)} rx={tall?28:14} fill="var(--chart-pane)" opacity={rsiOn||macdOn?0:1}/>
       <defs><pattern id={id+"late"} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="9" fill="var(--chart-axis-color)" fillOpacity=".35"/></pattern></defs>
       {lateAt>=0&&<rect x={x(lateAt)-step/2} y={volumeBottom-volumeHeight} width={Math.max(0,x(visible.length-1)+step/2-(x(lateAt)-step/2))} height={volumeHeight} rx="10" fill={`url(#${id+"late"})`}><title>Share counts here are still partial. The full count arrives about 15 minutes later.</title></rect>}
       {visible.map((b,i)=>{const w=Math.max(1,step-Math.min(2,step*.2)),sx=x(i)-w/2,tread=tall?7:3,h=b.volume>0?Math.max(tread,Math.min(1,b.volume/maxVol)*volumeHeight):0;return h?<g key={b.timestamp+":"+i}><path d={stepPath(sx,w,volumeBottom-h,volumeBottom)} fill={tone(b)} fillOpacity=".5"/><rect x={sx} y={volumeBottom-h} width={w} height={tread} rx={Math.min(tread,w)/2} fill={tone(b)}/>{b.volume>maxVol&&(tall||x(i)>340)&&<text x={Math.max(left+24,Math.min(right-24,x(i)))} y={volumeBottom-volumeHeight-6} textAnchor="middle" className="radar-chart-axis" fontWeight="700">{compactCount(b.volume)}</text>}</g>:null;})}</g>}
      {!stairs&&volumeVisible&&visible.map((b,i)=><rect key={b.timestamp+(fastInterval?":"+i:"")} x={x(i)-candleWidth/2} y={volumeBottom-b.volume/maxVol*volumeHeight} width={candleWidth} height={b.volume/maxVol*volumeHeight} fill={tone(b)} opacity=".40"/>)}
 </>;
}

type IndicatorPaneProps={
 studies:{rsi:Value[];macd:{line:Value[];signal:Value[];histogram:Value[]}};
 studyStart:number;studyEnd:number;rsiOn:boolean;macdOn:boolean;rsiTop:number;macdTop:number;
 rsiHeight:number;macdHeight:number;left:number;right:number;candleWidth:number;up:string;down:string;x:Scale;
};

export function ChartIndicatorPanes({studies,studyStart,studyEnd,rsiOn,macdOn,rsiTop,macdTop,rsiHeight,macdHeight,left,right,candleWidth,up,down,x}:IndicatorPaneProps){
 const ry=(n:number)=>rsiTop+17+(100-n)/100*(rsiHeight-23);
 const macdValues=[...studies.macd.line.slice(studyStart,studyEnd),...studies.macd.signal.slice(studyStart,studyEnd),...studies.macd.histogram.slice(studyStart,studyEnd)].filter((v):v is number=>v!==null);
 const macdMax=Math.max(.0000001,...macdValues.map(Math.abs)),my=(v:number)=>macdTop+macdHeight/2-v/macdMax*(macdHeight/2-18);
 return <>
      {rsiOn&&<g><line className="radar-chart-boundary" x1={left} x2={right} y1={rsiTop} y2={rsiTop}/><text x={left+4} y={rsiTop+13} className="radar-chart-axis" tabIndex={0}><title>{chartGlossaryExplanation("RSI")}</title>RSI 14</text>{[30,50,70].map(n=><g key={n}><line className="radar-chart-grid radar-grid-horizontal" x1={left} x2={right} y1={ry(n)} y2={ry(n)} strokeDasharray="3 3"/><text x={right+8} y={ry(n)+4} className="radar-chart-axis">{n}</text></g>)}<path d={linePath(studies.rsi,studyStart,studyEnd,x,ry)} fill="none" stroke="#34c77d" strokeWidth="1.5"/></g>}
      {macdOn&&<g><line className="radar-chart-boundary" x1={left} x2={right} y1={macdTop} y2={macdTop}/><text x={left+4} y={macdTop+13} className="radar-chart-axis" tabIndex={0}><title>{chartGlossaryExplanation("MACD")}</title>MACD 12, 26, 9</text><line x1={left} x2={right} y1={my(0)} y2={my(0)} className="radar-chart-grid radar-grid-horizontal"/><text x={right+8} y={my(0)+4} className="radar-chart-axis">0</text>{studies.macd.histogram.slice(studyStart,studyEnd).map((v,i)=>v===null?null:<rect key={i} x={x(i)-candleWidth/2} y={Math.min(my(v),my(0))} width={candleWidth} height={Math.max(1,Math.abs(my(v)-my(0)))} fill={v>=0?up:down} opacity=".7"/>)}<path d={linePath(studies.macd.line,studyStart,studyEnd,x,my)} stroke="#60a5fa" fill="none"/><path d={linePath(studies.macd.signal,studyStart,studyEnd,x,my)} stroke="#f59e0b" fill="none"/></g>}
 </>;
}
