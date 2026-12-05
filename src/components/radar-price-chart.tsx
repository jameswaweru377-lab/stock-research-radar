"use client";

import {useEffect,useId,useMemo,useRef,useState} from "react";
import type {PointerEvent as ReactPointerEvent,ReactNode,CSSProperties} from "react";
import type {CryptoQuote} from "../lib/market/crypto-market";
import {ChartCommandIcon} from "./chart-command-icon";
import type {SignalStage,SignalAction,Direction} from "../lib/market/technical-signals";
import type {ChartBar} from "../lib/market/chart-intervals";
import {anchoredVwap,resolveVwapAnchor,type VwapAnchorMode,directionalMovement,volumeProfile,supertrend,onBalanceVolume,rsiDivergence,bollingerSqueeze} from "../lib/market/technical-indicators";
import {analyzeChart} from "../lib/market/chart-analysis";
import {chartGeometry,chartPrice,chartPriceDomain,defaultChartSlots,pannableChartWindow,movePannableChartWindow,zoomChartWindow} from "../lib/market/chart-viewport";
import {sma,ema,rsi,bollinger,macd,heikinAshi,rangeCount,drawingChange,parseDrawings,chartCsv,drawingKinds,type Drawing,type DrawingKind,type ChartPoint,type ChartRange,type Value} from "../lib/market/chart-tools";
import {ChartSymbolPanel,ChartSymbolSearch} from "./chart-symbol-panel";
import {ChartAppearanceMenu,ChartArrangementMenu,ChartSaveMenu} from "./chart-layout-controls";
import {arrangements,canonicalInterval,defaultAppearance,isLightColor,parseChartSettings,preferencesKey,validChartSymbol,validChartInterval,type ChartAppearance,type ChartSettings,type Arrangement,type Comparison,type ChartView} from "../lib/market/chart-layouts";
import {validCryptoPair,cryptoIntervals} from "../lib/market/crypto-market";
import {regularSessionBounds} from "../lib/market/momentum-scan-slot";
import {chartGroups,parseBars} from "../lib/market/chart-intervals";

const modes=[["candles","Candles"],["bars","OHLC bars"],["line","Line"],["area","Area"],["heikin","Heikin-Ashi"]] as const;
type Mode=typeof modes[number][0];
const structureKinds:readonly string[]=["BOS","CHoCH","Liquidity sweep","Bullish FVG","Bearish FVG","Bullish order block","Bearish order block"];
const patternKinds:readonly string[]=["Morning Star","Evening Star","Bullish Engulfing","Bearish Engulfing","Hammer","Shooting Star","Doji"];
const indicators=[["sma20","SMA 20","#60a5fa"],["ema20","EMA 20","#34c77d"],["ema50","EMA 50","#dca34e"],["bollinger","Bollinger 20, 2","#34d399"],["rsi","RSI 14","#34c77d"],["macd","MACD 12, 26, 9","#60a5fa"],["smc","SMC structure","#a78bfa"],["patterns","Candlestick patterns","#f59e0b"],["avwap","Anchored VWAP","#dca34e"],["adx","ADX / DMI 14","#60a5fa"],["volumeProfile","Volume Profile","#94a3b8"],["supertrend","Supertrend 10, 3","#34d399"],["obv","OBV","#60a5fa"],["rsiDivergence","RSI divergence","#e45c69"],["squeeze","Bollinger squeeze","#dca34e"]] as const;
type Indicator=typeof indicators[number][0];
type Tool="crosshair"|DrawingKind;
type Axis="linear"|"log"|"percent";
type Zone="Africa/Nairobi"|"UTC"|"America/New_York";
type Replay={bars:ChartBar[];position:number;playing:boolean};
const toolNames:Record<Tool,string>={crosshair:"Pan / crosshair",trend:"Trend line",horizontal:"Horizontal level",vertical:"Vertical marker",rectangle:"Price zone",measure:"Measure",fib:"Fibonacci"};
const vol=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:8});
const linePath=(values:Value[],start:number,end:number,x:(i:number)=>number,y:(v:number)=>number)=>{let drawing=false;return values.slice(start,end).map((v,i)=>{if(v===null){drawing=false;return "";}const point=(drawing?"L":"M")+x(i)+" "+y(v);drawing=true;return point;}).join(" ");};

export function RadarPriceChart({bars,symbol,interval,volumeUnit="shares",volumeLabel="Volume",preset=null,sourceStatus,historyBars=bars,intervalControls,rangeControls,footerStatus,cryptoQuotes,quoteNow,embedded=false,sharedAppearance,paneId="",viewConfig,technicalMarker,technicalMarkers=[]}:{bars:ChartBar[];symbol:string;interval:string;volumeUnit?:string;volumeLabel?:string;preset?:ChartRange|null;sourceStatus?:string;historyBars?:ChartBar[];intervalControls?:ReactNode;rangeControls?:ReactNode;footerStatus?:ReactNode;cryptoQuotes?:readonly CryptoQuote[];quoteNow?:number;embedded?:boolean;sharedAppearance?:ChartAppearance;paneId?:string;viewConfig?:Pick<ChartView,"range"|"count">;technicalMarker?:{asOf:string|null;stage:SignalStage;action:SignalAction|null;direction:Direction|null};technicalMarkers?:{asOf:string;stage:SignalStage;action:SignalAction;direction:Direction}[]}) {
 const host=useRef<HTMLDivElement>(null),id=useId().replace(/:/g,"");
 const drag=useRef<{x:number;moved:boolean}|null>(null),drawingStart=useRef<ChartPoint|null>(null);
 const touchPoints=useRef(new Map<number,{x:number;y:number}>()),pinchDistance=useRef<number|null>(null);
 const [dimensions,setDimensions]=useState({width:640,height:460});
 const [mode,setMode]=useState<Mode>("candles"),[showVolume,setShowVolume]=useState(true);
 const [count,setCount]=useState<number|null>(null),[anchor,setAnchor]=useState<string|null>(null);
 const [cursor,setCursor]=useState<{index:number;y:number}|null>(null);
 const [selected,setSelected]=useState<Indicator[]>([]),[indicatorOpen,setIndicatorOpen]=useState(false);
 const [vwapMode,setVwapMode]=useState<VwapAnchorMode>("loaded"),[vwapManual,setVwapManual]=useState<{symbol:string;interval:string;timestamp:string}|null>(null);
 const [adxPeriod,setAdxPeriod]=useState(14),[superPeriod,setSuperPeriod]=useState(10),[superMultiplier,setSuperMultiplier]=useState(3),[profileBins,setProfileBins]=useState(24);
 const [axis,setAxis]=useState<Axis>("linear"),[zone,setZone]=useState<Zone>("Africa/Nairobi");
 const [showSymbols,setShowSymbols]=useState(!embedded),[focused,setFocused]=useState(false),[showDrawings,setShowDrawings]=useState(true);
 const [tool,setTool]=useState<Tool>("crosshair"),[drawings,setDrawings]=useState<Drawing[]>([]),[draft,setDraft]=useState<Drawing|null>(null),[storageReady,setStorageReady]=useState(false);
 const [redo,setRedo]=useState<Drawing[]>([]),[replay,setReplay]=useState<Replay|null>(null);
 const [localAppearance,setAppearance]=useState(defaultAppearance),[arrangement,setArrangement]=useState<Arrangement>("single"),[comparisons,setComparisons]=useState<Comparison[]>([]);
 const appearance=sharedAppearance??localAppearance;
 const up=appearance.up,down=appearance.down,tone=(bar:ChartBar)=>bar.close>=bar.open?up:down;
 const settings=useMemo<ChartSettings>(()=>({mode,indicators:selected,volume:showVolume,axis,zone,appearance:localAppearance,arrangement,comparisons,showSymbols}),[mode,selected,showVolume,axis,zone,localAppearance,arrangement,comparisons,showSymbols]);
 const settingsKey=embedded?preferencesKey+":pane:"+paneId:preferencesKey;
 const storageKey="radar.chart.drawings.v1:"+symbol+":"+interval+(embedded?":"+paneId:"");
 const chartView:ChartView={symbol,interval:canonicalInterval(interval),preset,range:viewConfig?.range??"recent",count:viewConfig?.count};
 const chartStyle={"--chart-bg":appearance.background==="auto"?"var(--panel)":appearance.background,"--chart-grid-color":appearance.grid==="auto"?"var(--line)":appearance.grid,"--chart-grid-opacity":appearance.gridOpacity/100,"--chart-axis-color":appearance.background==="auto"?"var(--sub)":isLightColor(appearance.background)?"#49556b":"#aab5c7","--chart-crosshair":appearance.crosshair==="auto"?"var(--chart-axis-color)":appearance.crosshair,"--chart-line":appearance.line,"--chart-label-bg":appearance.background==="auto"?"var(--ink)":isLightColor(appearance.background)?"#182131":"#e0e7f1","--chart-label-text":appearance.background==="auto"?"var(--panel)":isLightColor(appearance.background)?"#ffffff":"#111827"} as CSSProperties;
 useEffect(()=>{
  const frame=requestAnimationFrame(()=>{try{setDrawings(parseDrawings(JSON.parse(localStorage.getItem(storageKey)??"[]")));const p=parseChartSettings(JSON.parse(localStorage.getItem(settingsKey)??"{}"));
   setMode(p.mode);setSelected(p.indicators);setShowVolume(p.volume);setAxis(p.axis);setZone(p.zone);setAppearance(p.appearance);setArrangement(p.arrangement);setComparisons(p.comparisons);setShowSymbols(!embedded&&p.showSymbols);
  }catch{}finally{setStorageReady(true);}});return()=>cancelAnimationFrame(frame);
 },[storageKey,settingsKey,embedded]);
 useEffect(()=>{if(storageReady)try{localStorage.setItem(storageKey,JSON.stringify(drawings));}catch{}},[drawings,storageReady,storageKey]);
 useEffect(()=>{if(storageReady)try{localStorage.setItem(settingsKey,JSON.stringify(settings));}catch{}},[settings,settingsKey,storageReady]);
 useEffect(()=>{
  const node=host.current;if(!node)return;
  const measure=()=>{const r=node.getBoundingClientRect();if(r.width>0&&r.height>0)setDimensions(d=>d.width===Math.round(r.width)&&d.height===Math.round(r.height)?d:{width:Math.round(r.width),height:Math.round(r.height)});};
  measure();const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect();
 },[]);
 useEffect(()=>{
  if(!focused)return;
  const escape=(event:KeyboardEvent)=>{if(event.key==="Escape")setFocused(false);};window.addEventListener("keydown",escape);
  const old=document.body.style.overflow;document.body.style.overflow="hidden";
  return()=>{document.body.style.overflow=old;window.removeEventListener("keydown",escape);};
 },[focused]);
 useEffect(()=>{
  if(!replay?.playing)return;
  const timer=window.setInterval(()=>setReplay(old=>old?{...old,position:Math.min(old.bars.length,old.position+1),playing:old.position+1<old.bars.length}:old),700);
  return()=>window.clearInterval(timer);
 },[replay?.playing]);

 const source=replay?replay.bars.slice(0,replay.position):historyBars;
 // Include loaded history preceding the visible selection for indicator warm-up.
 const studyBars=source;
 const sourceOffset=Math.max(0,studyBars.length-source.length);
 const closes=useMemo(()=>studyBars.map(b=>b.close),[studyBars]);
 const studies=useMemo(()=>({sma20:sma(closes,20),ema20:ema(closes,20),ema50:ema(closes,50),bollinger:bollinger(closes),rsi:rsi(closes),macd:macd(closes)}),[closes]);
 const latestDate=studyBars.at(-1)?.timestamp.slice(0,10);
 const sessionStart=!validCryptoPair(symbol)&&latestDate?regularSessionBounds(latestDate)?.start??null:null;
 const manualTimestamp=vwapManual?.symbol===symbol&&vwapManual.interval===interval?vwapManual.timestamp:null;
 const advanced=useMemo(()=>{
  // These studies are opt-in. No new network requests, and divergence never uses a forming candle.
  const completed=studyBars.slice(0,-1);
  return {
   avwap:selected.includes("avwap")?anchoredVwap(studyBars,resolveVwapAnchor(studyBars,vwapMode,manualTimestamp,sessionStart)):null,
   adx:selected.includes("adx")?directionalMovement(studyBars,adxPeriod):null,
   profile:selected.includes("volumeProfile")?volumeProfile(completed.slice(-240),profileBins):null,
   supertrend:selected.includes("supertrend")?supertrend(studyBars,superPeriod,superMultiplier):null,
   obv:selected.includes("obv")?onBalanceVolume(studyBars):null,
   divergence:selected.includes("rsiDivergence")?rsiDivergence(completed):[],
   squeeze:selected.includes("squeeze")?bollingerSqueeze(studyBars):null,
  };
 },[studyBars,selected,vwapMode,manualTimestamp,sessionStart,adxPeriod,superPeriod,superMultiplier,profileBins]);
 const smc=useMemo(()=>analyzeChart(studyBars,!interval.endsWith("T")),[studyBars,interval]);
 const display=useMemo(()=>mode==="heikin"?heikinAshi(studyBars).slice(sourceOffset):source,[mode,studyBars,sourceOffset,source]);
 const rsiOn=selected.includes("rsi"),macdOn=selected.includes("macd"),smcOn=selected.includes("smc"),patternsOn=selected.includes("patterns");
 const structureEvents=smc.events.filter(event=>structureKinds.includes(event.kind));
 const patternEvents=smc.events.filter(event=>patternKinds.includes(event.kind));
 const visibleEvents=[...(smcOn?structureEvents:[]),...(patternsOn?patternEvents:[])];
 const fastInterval=interval.endsWith("s")||interval.toLowerCase().includes("tick");
 const area=chartGeometry(dimensions.width,dimensions.height,showVolume,Number(rsiOn)+Number(macdOn),fastInterval);
 const {width,height,left,right,top,priceBottom,volumeBottom,finalBottom,indicatorHeight}=area;
 const defaultSlots=defaultChartSlots(area.capacity,fastInterval);
 const visibleCount=count??(preset&&!replay?Math.max(1,rangeCount(source,preset)):Math.min(defaultSlots,replay?source.length:bars.length||source.length));
 const view=pannableChartWindow(source,anchor,visibleCount),visible=view.bars,visual=display.slice(view.start,view.end);
 const first=visible[0],last=visible.at(-1),visualLast=visual.at(-1);
 const selectedIndex=cursor?Math.min(cursor.index,visible.length-1):visible.length-1;
 const active=visible[selectedIndex],studyStart=view.start+sourceOffset,studyEnd=view.end+sourceOffset;
 const plottedEvents=visibleEvents.filter(event=>visible.some(bar=>bar.timestamp===event.timestamp));
 const shift=(delta:number)=>{setCursor(null);setCount(old=>old??view.slots);setAnchor(old=>movePannableChartWindow(source,old,view.slots,delta));};
 const zoom=(direction:number)=>{setCursor(null);setCount(zoomChartWindow(view.slots,direction,source.length)||null);};
 const reset=()=>{setCount(null);setAnchor(null);setCursor(null);};
 const fit=()=>{setCount(source.length||null);setAnchor(null);setCursor(null);};
 useEffect(()=>{const node=host.current;if(!node)return;const wheel=(event:WheelEvent)=>{if(!source.length)return;event.preventDefault();setCursor(null);if(event.shiftKey||Math.abs(event.deltaX)>Math.abs(event.deltaY)){setCount(old=>old??view.slots);setAnchor(old=>movePannableChartWindow(source,old,view.slots,Math.sign(event.deltaX||event.deltaY)*Math.max(1,Math.round(view.slots/12))));}else if(event.deltaY)setCount(old=>zoomChartWindow(old??view.slots,event.deltaY<0?1:-1,source.length)||null);};node.addEventListener("wheel",wheel,{passive:false});return()=>node.removeEventListener("wheel",wheel);},[source,view.slots]);
 const toggleIndicator=(value:Indicator)=>setSelected(old=>old.includes(value)?old.filter(v=>v!==value):[...old,value]);
 const selectTool=(value:Tool)=>{drawingStart.current=null;setDraft(null);setTool(value);};
 const addDrawing=(d:Drawing)=>{setDrawings(old=>[...old,d].slice(-100));setRedo([]);};
 const undo=()=>{const last=drawings.at(-1);if(last){setRedo(old=>[...old,last]);setDrawings(old=>old.slice(0,-1));}};
 const redoDrawing=()=>{const next=redo.at(-1);if(next){setDrawings(old=>[...old,next].slice(-100));setRedo(old=>old.slice(0,-1));}};
 const startReplay=()=>{if(bars.length<2)return;selectTool("crosshair");setReplay({bars:bars.map(b=>({...b})),position:Math.max(1,Math.floor(bars.length*.25)),playing:false});reset();};
 const endReplay=()=>{setReplay(null);reset();};
 const exportCsv=()=>{const url=URL.createObjectURL(new Blob([chartCsv(source)],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=symbol.replace("/","-")+"-"+interval.replace(/[^A-Za-z0-9]/g,"")+"-ohlcv.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const exportSvg=()=>{const svg=host.current?.querySelector("svg");if(!svg)return;
  const copy=svg.cloneNode(true) as SVGSVGElement,css=getComputedStyle(svg);
  copy.setAttribute("xmlns","http://www.w3.org/2000/svg");copy.setAttribute("width",String(dimensions.width));copy.setAttribute("height",String(dimensions.height));
  copy.setAttribute("style",["--line","--sub","--ink","--panel","--accent","--chart-bg","--chart-grid-color","--chart-grid-opacity","--chart-axis-color","--chart-crosshair","--chart-label-bg","--chart-label-text","--chart-line"].map(k=>k+":"+css.getPropertyValue(k)).join(";")+";font-family:Arial,sans-serif");
  const style=document.createElementNS("http://www.w3.org/2000/svg","style");style.textContent=".radar-chart-grid{stroke:var(--chart-grid-color);stroke-opacity:var(--chart-grid-opacity);stroke-width:1}svg[data-grid=horizontal] .radar-grid-vertical,svg[data-grid=vertical] .radar-grid-horizontal,svg[data-grid=none] .radar-chart-grid{display:none}.radar-chart-boundary{fill:none;stroke:var(--line);stroke-width:1}.radar-chart-axis{font-size:11px;fill:var(--chart-axis-color)}.radar-chart-crosshair{stroke:var(--chart-crosshair);stroke-dasharray:4 4;opacity:.7}";
  const background=document.createElementNS("http://www.w3.org/2000/svg","rect");background.setAttribute("width","100%");background.setAttribute("height","100%");background.setAttribute("fill","var(--chart-bg)");
  copy.prepend(style,background);const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:"image/svg+xml"}));
  const a=document.createElement("a");a.href=url;a.download=symbol.replace("/","-")+"-"+interval.replace(/[^A-Za-z0-9]/g,"")+".svg";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const pinchGap=()=>{const [a,b]=Array.from(touchPoints.current.values());return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;};

 const overlaySeries:{label:string;values:Value[];color:string;dash?:string}[]=[];
 for(const [key,label,color] of indicators){
  if(!selected.includes(key))continue;
  if(key==="sma20"||key==="ema20"||key==="ema50")overlaySeries.push({label,values:studies[key],color});
  if(key==="avwap"&&advanced.avwap)overlaySeries.push({label:"AVWAP ("+vwapMode+", estimate)",values:advanced.avwap,color});
  if(key==="supertrend"&&advanced.supertrend)overlaySeries.push({label:"Supertrend "+superPeriod+", "+superMultiplier,values:advanced.supertrend.line,color});
  if(key==="bollinger")overlaySeries.push({label:"BB upper",values:studies.bollinger.upper,color,dash:"4 3"},{label:"BB middle",values:studies.bollinger.middle,color},{label:"BB lower",values:studies.bollinger.lower,color,dash:"4 3"});
 }
 const domain=chartPriceDomain(visual,interval);
 const lo=visual.length?Math.min(...visual.map(b=>b.low)):0;
 const min=axis==="log"?Math.max(lo*.0001,domain.low,1e-12):domain.low,max=domain.high;
 const transform=(n:number)=>axis==="log"?Math.log(Math.max(n,1e-12)):n;
 const minT=transform(min),maxT=transform(max);
 const y=(n:number)=>top+(maxT-transform(n))/(maxT-minT)*(priceBottom-top);
 const yPrice=(py:number)=>{const v=maxT-(py-top)/(priceBottom-top)*(maxT-minT);return axis==="log"?Math.exp(v):v;};
 const axisLabel=(n:number)=>axis==="percent"&&first?(n/first.close*100-100).toFixed(2)+"%":chartPrice(n);
 const step=(right-left)/view.slots,x=(i:number)=>left+(i+view.leadingBlank+.5)*step;
 const indexAt=(px:number)=>Math.floor((px-left)/step)-view.leadingBlank;
 const candleWidth=Math.min(18,Math.max(1,step*.9));
 const maxVol=Math.max(1e-12,...visible.map(b=>b.volume)),volumeHeight=Math.max(1,volumeBottom-priceBottom-20);
 const ticks=Math.max(2,Math.floor((right-left)/120));
 const labels=[...new Set(Array.from({length:ticks},(_,i)=>Math.round(i*(Math.max(0,visible.length-1))/(ticks-1))))];
 const gridCount=Math.max(2,Math.floor((priceBottom-top)/65));
 const tz=zone==="Africa/Nairobi"?"EAT":zone==="America/New_York"?"New York":"UTC";
 const time=new Intl.DateTimeFormat("en-GB",{timeZone:zone,day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
 const day=new Intl.DateTimeFormat("en-GB",{timeZone:zone,year:"numeric",month:"numeric",day:"numeric"});
 const sameDate=first&&last&&day.format(new Date(first.timestamp))===day.format(new Date(last.timestamp));
 const timeFormatter=new Intl.DateTimeFormat("en-GB",sameDate?{timeZone:zone,hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}:{timeZone:zone,day:"numeric",month:"short",...(interval.endsWith("d")?{}:{hour:"2-digit",minute:"2-digit",hourCycle:"h23"})});
 const position=(e:ReactPointerEvent<SVGSVGElement>)=>{const r=e.currentTarget.getBoundingClientRect();return {px:(e.clientX-r.left)*width/r.width,py:(e.clientY-r.top)*height/r.height};};
 const drawingPoint=(px:number,py:number):ChartPoint|null=>{if(!visible.length)return null;const idx=Math.max(0,Math.min(visible.length-1,indexAt(px)));return {timestamp:visible[idx].timestamp,price:Math.max(0,yPrice(Math.max(top,Math.min(priceBottom,py))))};};
 const pointX=(p:ChartPoint)=>{const stamp=Date.parse(p.timestamp);if(stamp<Date.parse(source[0]?.timestamp??""))return x(-1-view.start);let i=source.findIndex(b=>Date.parse(b.timestamp)>=stamp);if(i<0)i=source.length;return x(i-view.start);};
 const drawingNode=(d:Drawing,key:number|string)=>{
  const xa=pointX(d.a),xb=pointX(d.b),ya=y(d.a.price),yb=y(d.b.price),color="#80b9cf";
  const change=drawingChange(d.a.price,d.b.price);
  return <g key={key} stroke={color} fill="none" strokeWidth="1.5" pointerEvents="none">
   {d.kind==="horizontal"?<><line x1={left} x2={right} y1={ya} y2={ya} strokeDasharray="5 3"/><text x={right-8} y={ya-5} textAnchor="end" fill={color} stroke="none" fontSize="11">{chartPrice(d.a.price)}</text></>:d.kind==="vertical"?<line x1={xa} x2={xa} y1={top} y2={priceBottom} strokeDasharray="5 3"/>:d.kind==="rectangle"?<rect x={Math.min(xa,xb)} y={Math.min(ya,yb)} width={Math.abs(xb-xa)} height={Math.abs(yb-ya)} fill={color} fillOpacity=".14"/>:d.kind==="fib"?[0,.236,.382,.5,.618,.786,1].map(level=>{const py=y(d.a.price+(d.b.price-d.a.price)*level);return <g key={level}><line x1={Math.min(xa,xb)} x2={Math.max(xa,xb)} y1={py} y2={py}/><text x={Math.min(xa,xb)+5} y={py-4} fill={color} stroke="none" fontSize="10">{(level*100).toFixed(1)}% · {chartPrice(d.a.price+(d.b.price-d.a.price)*level)}</text></g>;}):<><line x1={xa} y1={ya} x2={xb} y2={yb} strokeDasharray={d.kind==="measure"?"4 3":undefined}/><circle cx={xa} cy={ya} r="3" fill={color}/><circle cx={xb} cy={yb} r="3" fill={color}/>{d.kind==="measure"&&<text x={(xa+xb)/2} y={Math.min(ya,yb)-8} fill={color} stroke="none" textAnchor="middle" fontSize="11">{change.difference>=0?"+":""}{change.difference.toFixed(4)} · {change.percent===null?"n/a":change.percent.toFixed(2)+"%"} </text>}</>}
  </g>;
 };
 const rsiTop=volumeBottom,macdTop=volumeBottom+(rsiOn?indicatorHeight:0);
 const ry=(n:number)=>rsiTop+17+(100-n)/100*(indicatorHeight-23);
 const macdValues=[...studies.macd.line.slice(studyStart,studyEnd),...studies.macd.signal.slice(studyStart,studyEnd),...studies.macd.histogram.slice(studyStart,studyEnd)].filter((v):v is number=>v!==null);
 const macdMax=Math.max(.0000001,...macdValues.map(Math.abs)),my=(v:number)=>macdTop+indicatorHeight/2-v/macdMax*(indicatorHeight/2-18);
 const plotRefId=id+"price";

 return <section className={"radar-chart-surface"+(embedded?" radar-chart-embedded":"")+(focused?" radar-chart-focused":"")} aria-label={symbol+" chart workspace"}>
  <div className="radar-chart-tools radar-chart-main-tools">
   <div className="radar-chart-command-leading">{!embedded&&<ChartSymbolSearch symbol={symbol} compact/>}{intervalControls}</div>
   <div className="radar-chart-toolgroup radar-chart-command-actions" role="group" aria-label="Chart style">
    <label className="radar-chart-select"><ChartCommandIcon name="candles"/><select aria-label="Chart style" value={mode} onChange={e=>setMode(e.target.value as Mode)}>{modes.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    <button aria-pressed={showVolume} onClick={()=>setShowVolume(v=>!v)}><ChartCommandIcon name="volume"/>Volume</button>
    <button aria-expanded={indicatorOpen} onClick={()=>setIndicatorOpen(v=>!v)}><ChartCommandIcon name="indicator"/>Indicators {selected.length?("("+selected.length+")"):""}</button>
    <button aria-pressed={!!replay} disabled={!replay&&bars.length<2} onClick={()=>replay?endReplay():startReplay()}><ChartCommandIcon name="replay"/>Replay</button>
    {!embedded&&<><ChartArrangementMenu value={arrangement} onChange={setArrangement} appearance={appearance}/><ChartAppearanceMenu appearance={appearance} onChange={setAppearance}/><ChartSaveMenu settings={settings} view={chartView} ready={storageReady}/><button aria-pressed={showSymbols} onClick={()=>setShowSymbols(v=>!v)}><ChartCommandIcon name="symbols"/>Symbols</button></>}
    <details className="radar-command-menu"><summary><ChartCommandIcon name="export"/>Export</summary><div><button disabled={!source.length} onClick={exportCsv} title={volumeLabel==="Trade volume"?"Download quote-midpoint OHLC and executed trade volume":"Download actual loaded OHLCV data"}>CSV</button><button disabled={!source.length} onClick={exportSvg} title="Save chart as SVG image">Save image</button></div></details>
    <button aria-pressed={focused} onClick={()=>setFocused(v=>!v)}><ChartCommandIcon name="focus"/>{focused?"Exit focus":"Focus chart"}</button>
   </div>
  </div>
  {indicatorOpen&&<div className="radar-indicator-picker" role="group" aria-label="Indicators">{indicators.map(([key,label,color])=><button key={key} aria-pressed={selected.includes(key)} onClick={()=>toggleIndicator(key)}><span style={{background:color}}/>{label}</button>)}<button onClick={()=>setSelected([])}>Clear indicators</button><span className="muted">Calculated from available closes; insufficient history stays blank.</span></div>}
  {indicatorOpen&&selected.some(key=>["avwap","adx","supertrend","volumeProfile"].includes(key))&&<div className="radar-indicator-picker" role="group" aria-label="Indicator parameters">
   {selected.includes("avwap")&&<><label>VWAP anchor <select value={vwapMode} onChange={e=>setVwapMode(e.target.value as VwapAnchorMode)}><option value="loaded">Loaded start</option><option value="session">US regular session open (stocks)</option><option value="swing-low">Confirmed swing low</option><option value="swing-high">Confirmed swing high</option><option value="breakout">Latest 20-bar close breakout</option><option value="manual">Manual candle</option></select></label>{vwapMode==="manual"&&<label>Manual candle <select value={manualTimestamp??""} onChange={e=>setVwapManual(e.target.value?{symbol,interval,timestamp:e.target.value}:null)}><option value="">Choose a loaded candle</option>{visible.map(b=><option key={b.timestamp} value={b.timestamp}>{b.timestamp}</option>)}{manualTimestamp&&!visible.some(b=>b.timestamp===manualTimestamp)&&<option value={manualTimestamp}>{manualTimestamp} (outside view)</option>}</select></label>}</>}
   {selected.includes("adx")&&<label>ADX period <select value={adxPeriod} onChange={e=>setAdxPeriod(Number(e.target.value))}>{[7,14,21,28].map(n=><option key={n}>{n}</option>)}</select></label>}
   {selected.includes("supertrend")&&<><label>Supertrend period <select value={superPeriod} onChange={e=>setSuperPeriod(Number(e.target.value))}>{[7,10,14,21].map(n=><option key={n}>{n}</option>)}</select></label><label>Multiplier <select value={superMultiplier} onChange={e=>setSuperMultiplier(Number(e.target.value))}>{[1.5,2,3,4].map(n=><option key={n}>{n}</option>)}</select></label></>}
   {selected.includes("volumeProfile")&&<label>Profile bins <select value={profileBins} onChange={e=>setProfileBins(Number(e.target.value))}>{[12,24,48].map(n=><option key={n}>{n}</option>)}</select></label>}
   <span className="muted">Chart-only settings. Missing anchors stay blank. Swing and breakout anchors are retrospective chart studies, not entry signals.</span>
  </div>}
  {replay&&<div className="radar-replay" role="group" aria-label="Historical replay"><strong>HISTORICAL REPLAY</strong><button onClick={()=>setReplay(old=>old?{...old,playing:!old.playing&&old.position<old.bars.length}:old)} disabled={replay.position>=replay.bars.length}>{replay.playing?"Pause":"Play"}</button><button onClick={()=>setReplay(old=>old?{...old,position:Math.min(old.bars.length,old.position+1),playing:false}:old)} disabled={replay.position>=replay.bars.length}>Step</button><label>Bar <input type="range" min={1} max={replay.bars.length} value={replay.position} onChange={e=>{setReplay(old=>old?{...old,position:Number(e.target.value),playing:false}:old);reset();}}/></label><span>{replay.position}/{replay.bars.length} · {time.format(new Date(replay.bars[replay.position-1].timestamp))}</span><button onClick={endReplay}>Return to current chart</button></div>}
  <div className="radar-chart-workbench" data-side={showSymbols&&!embedded}>
   <div className="radar-chart-mosaic" data-layout={embedded?"single":arrangement}>
   <div className="radar-chart-center">
    <div className="radar-chart-readout">
     <strong>{symbol} <span className="muted">/ {interval}</span></strong>
     {sourceStatus&&<span className="radar-chart-feed">{replay?"Historical replay":sourceStatus}</span>}
     {active?<><span className="radar-chart-readout-time">{time.format(new Date(active.timestamp))} {tz}</span><span>O <b>{chartPrice(active.open)}</b></span><span>H <b>{chartPrice(active.high)}</b></span><span>L <b>{chartPrice(active.low)}</b></span><span>C <b style={{color:tone(active)}}>{chartPrice(active.close)}</b></span><span>{volumeLabel==="Trade volume"?"Trade vol":"Vol"} <b>{vol(active.volume)}</b> {volumeUnit}</span></>:<span className="muted">Waiting for verified observations</span>}
     {mode==="heikin"&&<span className="muted">Heikin-Ashi visual · actual OHLC above</span>}
    </div>
    {selected.length>0&&<div className="radar-chart-studies">{overlaySeries.map(s=><span style={{color:s.color}} key={s.label}>{s.label} {s.values[studyStart+selectedIndex]==null?"Needs history":chartPrice(s.values[studyStart+selectedIndex]!)}</span>)}{rsiOn&&<span>RSI {studies.rsi[studyStart+selectedIndex]?.toFixed(2)??"Needs history"}</span>}{macdOn&&<span>MACD {studies.macd.line[studyStart+selectedIndex]?.toFixed(4)??"Needs history"}</span>}</div>}
    {(advanced.adx||advanced.obv||advanced.squeeze||selected.includes("volumeProfile")||selected.includes("rsiDivergence"))&&<div className="radar-chart-studies">
     {advanced.adx&&<span>ADX {advanced.adx.adx[studyStart+selectedIndex]?.toFixed(1)??"Needs history"} · +DI {advanced.adx.plusDI[studyStart+selectedIndex]?.toFixed(1)??"—"} · −DI {advanced.adx.minusDI[studyStart+selectedIndex]?.toFixed(1)??"—"}</span>}
     {advanced.obv&&<span>OBV {advanced.obv[studyStart+selectedIndex]?.toLocaleString()??"Needs history"}</span>}
     {selected.includes("volumeProfile")&&<span>Volume Profile (last 240 completed candles, estimate) {advanced.profile?"POC "+chartPrice(advanced.profile.poc)+" · VAH "+chartPrice(advanced.profile.vah)+" · VAL "+chartPrice(advanced.profile.val):"Unavailable"}</span>}
     {selected.includes("rsiDivergence")&&<span>RSI divergence: {advanced.divergence.filter(e=>e.detectedIndex<=studyStart+selectedIndex).at(-1)?.kind??"None confirmed"}</span>}
     {advanced.squeeze&&<span>Bollinger squeeze: {advanced.squeeze[studyStart+selectedIndex]?.released?"Released":advanced.squeeze[studyStart+selectedIndex]?.compressed?"Compressed":advanced.squeeze[studyStart+selectedIndex]?"Not compressed":"Needs history"}</span>}
    </div>}
    {tool!=="crosshair"&&<p className="radar-drawing-hint">Drag across the chart to draw {toolNames[tool].toLowerCase()}. For a level or marker, tap once. Drawings stay on this symbol and interval.</p>}
    <div className="radar-chart-graph">
     <div className="radar-chart-drawing-deck" role="group" aria-label="Chart drawing tools">
      {(["crosshair",...drawingKinds] as Tool[]).map(t=><button key={t} aria-label={toolNames[t]} aria-pressed={tool===t} disabled={t!=="crosshair"&&(!source.length||!!replay)} title={toolNames[t]} onClick={()=>selectTool(t)}><ChartCommandIcon name={t}/></button>)}
      <div className="radar-chart-drawing-actions"><button title="Undo last drawing" aria-label="Undo drawing" disabled={!drawings.length} onClick={undo}><ChartCommandIcon name="undo"/></button><button title="Redo drawing" aria-label="Redo drawing" disabled={!redo.length} onClick={redoDrawing}><ChartCommandIcon name="redo"/></button><button title={showDrawings?"Hide drawings":"Show drawings"} aria-label={showDrawings?"Hide drawings":"Show drawings"} onClick={()=>setShowDrawings(v=>!v)} aria-pressed={showDrawings}><ChartCommandIcon name={showDrawings?"eye":"hidden"}/></button><button title="Clear drawings" aria-label="Clear drawings" disabled={!drawings.length} onClick={()=>{setRedo([...redo,...drawings.slice().reverse()]);setDrawings([]);}}><ChartCommandIcon name="trash"/></button></div>
     </div>
    <div ref={host} className="radar-chart-plot" data-fast={fastInterval?"true":"false"} data-panels={Number(rsiOn)+Number(macdOn)} style={chartStyle}>
     {!last?<div className="radar-chart-empty" role="status">No verified chart observations available.</div>:<svg className="radar-chart-svg" data-drawing={tool!=="crosshair"} data-grid={appearance.gridLines} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={symbol+" "+mode+" price chart; use arrow keys to pan and plus or minus to zoom"} tabIndex={0}
      onKeyDown={e=>{switch(e.key){case"ArrowLeft":shift(-Math.max(1,Math.round(visible.length/8)));break;case"ArrowRight":shift(Math.max(1,Math.round(visible.length/8)));break;case"+":case"=":zoom(1);break;case"-":zoom(-1);break;case"Home":reset();break;case"Escape":selectTool("crosshair");break;default:return;}e.preventDefault();}}
      onPointerDown={e=>{if(e.button!==0)return;const {px,py}=position(e);if(px<left||px>=right||py<top||py>finalBottom)return;e.currentTarget.setPointerCapture(e.pointerId);
       if(tool==="crosshair"){if(e.pointerType==="touch"){touchPoints.current.set(e.pointerId,{x:e.clientX,y:e.clientY});if(touchPoints.current.size>1){pinchDistance.current=pinchGap();drag.current=null;setCursor(null);return;}}drag.current={x:e.clientX,moved:false};return;}if(py>priceBottom)return;const p=drawingPoint(px,py);if(!p)return;if(tool==="horizontal"||tool==="vertical"){addDrawing({kind:tool,a:p,b:p});return;}drawingStart.current=p;setDraft({kind:tool,a:p,b:p});}}
      onPointerUp={e=>{touchPoints.current.delete(e.pointerId);if(touchPoints.current.size<2)pinchDistance.current=null;if(drawingStart.current&&tool!=="crosshair"){const {px,py}=position(e),p=drawingPoint(px,py);if(p)addDrawing({kind:tool,a:drawingStart.current,b:p});drawingStart.current=null;setDraft(null);}drag.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}
      onPointerCancel={()=>{touchPoints.current.clear();pinchDistance.current=null;drag.current=null;drawingStart.current=null;setDraft(null);setCursor(null);}}
      onDoubleClick={()=>{if(tool==="crosshair")reset();}}
      onPointerLeave={()=>{if(!drag.current&&!drawingStart.current)setCursor(null);}}
      onPointerMove={e=>{const {px,py}=position(e);if(touchPoints.current.has(e.pointerId)){touchPoints.current.set(e.pointerId,{x:e.clientX,y:e.clientY});if(touchPoints.current.size>1){const distance=pinchGap(),previous=pinchDistance.current;if(previous&&distance>previous*1.14){zoom(1);pinchDistance.current=distance;}else if(previous&&distance<previous*.87){zoom(-1);pinchDistance.current=distance;}return;}}if(drawingStart.current&&tool!=="crosshair"){const p=drawingPoint(px,py);if(p)setDraft({kind:tool,a:drawingStart.current,b:p});return;}
       if(drag.current){const dx=e.clientX-drag.current.x,delta=Math.trunc(dx/Math.max(2,step));if(delta!==0){drag.current.x+=delta*Math.max(2,step);drag.current.moved=true;shift(-delta);return;}if(drag.current.moved)return;}
       if(px<left||px>=right||py<top||py>finalBottom||indexAt(px)<0||indexAt(px)>=visible.length){setCursor(null);return;}setCursor({index:Math.max(0,Math.min(visible.length-1,indexAt(px))),y:py});}}>
      <defs><clipPath id={plotRefId}><rect x={left} y={top} width={right-left} height={priceBottom-top}/></clipPath><linearGradient id={id+"area"} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--chart-line)" stopOpacity=".30"/><stop offset="100%" stopColor="var(--chart-line)" stopOpacity=".02"/></linearGradient></defs>
      {Array.from({length:gridCount+1},(_,i)=>{const py=top+(priceBottom-top)*i/gridCount;return <g key={i}><line className="radar-chart-grid radar-grid-horizontal" x1={left} x2={right} y1={py} y2={py}/><text x={right+8} y={py+4} className="radar-chart-axis">{axisLabel(yPrice(py))}</text></g>;})}
      {labels.map(i=><g key={i}><line className="radar-chart-grid radar-grid-vertical" x1={x(i)} x2={x(i)} y1={top} y2={finalBottom}/><text x={Math.max(left+36,Math.min(right-36,x(i)))} y={height-10} textAnchor="middle" className="radar-chart-axis">{timeFormatter.format(new Date(visible[i].timestamp))}</text></g>)}
      <path className="radar-chart-boundary" d={`M${right} 0 V${finalBottom+5} H${left}`}/>
      {showVolume&&<><line className="radar-chart-boundary" x1={left} x2={right} y1={priceBottom+5} y2={priceBottom+5}/><text x={left+4} y={priceBottom+19} className="radar-chart-axis">{volumeLabel}</text></>}
      <g clipPath={`url(#${plotRefId})`}>
      {visual.map((b,i)=><g key={b.timestamp+":"+i}>
       {(mode==="candles"||mode==="heikin")&&<><line x1={x(i)} x2={x(i)} y1={y(b.high)} y2={y(b.low)} stroke={tone(b)}/><rect x={x(i)-candleWidth/2} y={Math.min(y(b.open),y(b.close))} width={candleWidth} height={Math.max(1,Math.abs(y(b.open)-y(b.close)))} fill={tone(b)} rx=".5"/></>}
       {mode==="bars"&&<path d={`M${x(i)} ${y(b.high)} V${y(b.low)} M${x(i)-candleWidth/2} ${y(b.open)} H${x(i)} M${x(i)} ${y(b.close)} H${x(i)+candleWidth/2}`} stroke={tone(b)} fill="none"/>}
      </g>)}
      {(mode==="line"||mode==="area")&&<>{mode==="area"&&<polygon points={x(0)+","+priceBottom+" "+visible.map((b,i)=>x(i)+","+y(b.close)).join(" ")+" "+x(visible.length-1)+","+priceBottom} fill={`url(#${id+"area"})`}/>}<polyline points={visible.map((b,i)=>x(i)+","+y(b.close)).join(" ")} fill="none" stroke="var(--chart-line)" strokeWidth="2"/>{visible.length===1&&<circle cx={x(0)} cy={y(last.close)} r="3" fill="var(--chart-line)"/>}</>}
      {overlaySeries.map(s=><path key={s.label} d={linePath(s.values,studyStart,studyEnd,x,y)} fill="none" stroke={s.color} strokeWidth="1.4" strokeDasharray={s.dash}/>)}
      {!replay&&technicalMarkers.map(marker=>{const i=visible.findIndex(b=>b.timestamp===marker.asOf);return i<0?null:<g key={"episode-"+marker.asOf} pointerEvents="none"><title>{marker.action+" · recorded research episode"}</title><circle cx={x(i)} cy={y(visible[i].close)} r="5" fill={marker.direction==="bullish"?up:down}/><text x={Math.max(left+4,Math.min(right-100,x(i)-40))} y={Math.max(top+12,Math.min(priceBottom-5,y(visible[i].close)-12))} fontSize="10" fontWeight="bold" fill={marker.direction==="bullish"?up:down}>{marker.action} · {marker.stage.toUpperCase()}</text></g>;})}
      {!replay&&technicalMarker&&technicalMarker.action&&technicalMarker.stage!=="none"&&visible.map((b,i)=>b.timestamp!==technicalMarker.asOf?null:<g key={"technical-"+b.timestamp} pointerEvents="none"><title>{"Current research setup: "+technicalMarker.action+" · "+technicalMarker.stage.toUpperCase()}</title><circle cx={x(i)} cy={y(b.close)} r="5" fill={technicalMarker.direction==="bullish"?up:down}/><text x={Math.max(left+4,Math.min(right-100,x(i)-40))} y={Math.max(top+12,Math.min(priceBottom-5,y(b.close)-12))} fontSize="10" fontWeight="bold" fill={technicalMarker.direction==="bullish"?up:down}>{technicalMarker.action} · {technicalMarker.stage.toUpperCase()}</text></g>)}
      {advanced.divergence.filter(event=>event.detectedIndex>=studyStart&&event.detectedIndex<studyEnd).map(event=>{const i=event.detectedIndex-studyStart;const bullish=event.kind.endsWith("bullish");return <g key={event.kind+event.detectedIndex} pointerEvents="none"><circle cx={x(i)} cy={y(visible[i].close)} r="4" fill={bullish?up:down}/><title>{event.kind} RSI divergence, detected after pivot confirmation</title></g>;})}
      {advanced.profile&&[["POC",advanced.profile.poc],["VAH",advanced.profile.vah],["VAL",advanced.profile.val]].map(([label,price])=><g key={label} pointerEvents="none"><line x1={left} x2={right} y1={y(Number(price))} y2={y(Number(price))} stroke="#94a3b8" strokeDasharray="3 4"/><text x={left+4} y={y(Number(price))-4} fontSize="10" fill="#94a3b8">{label}</text></g>)}
      {plottedEvents.map((event,i)=><g key={event.kind+":"+event.index+":"+i} pointerEvents="none"><line x1={x(visible.findIndex(bar=>bar.timestamp===event.timestamp))} x2={right} y1={y(event.level)} y2={y(event.level)} stroke={event.direction==="bullish"?"#16a36a":event.direction==="bearish"?"#dc5360":"#94a3b8"} strokeDasharray="5 4" strokeWidth="1.3" opacity=".9"/><text x={left+6} y={y(event.level)-4} fontSize="10" fill={event.direction==="bullish"?"#16a36a":event.direction==="bearish"?"#dc5360":"#94a3b8"}>{event.kind}</text></g>)}
      {showDrawings&&!replay&&drawings.map(drawingNode)}{draft&&drawingNode(draft,"draft")}
      </g>
      {showVolume&&visible.map((b,i)=><rect key={b.timestamp+":"+i} x={x(i)-candleWidth/2} y={volumeBottom-b.volume/maxVol*volumeHeight} width={candleWidth} height={b.volume/maxVol*volumeHeight} fill={tone(b)} opacity=".47"/>)}
      {rsiOn&&<g><line className="radar-chart-boundary" x1={left} x2={right} y1={rsiTop} y2={rsiTop}/><text x={left+4} y={rsiTop+13} className="radar-chart-axis">RSI 14</text>{[30,50,70].map(n=><g key={n}><line className="radar-chart-grid radar-grid-horizontal" x1={left} x2={right} y1={ry(n)} y2={ry(n)} strokeDasharray="3 3"/><text x={right+8} y={ry(n)+4} className="radar-chart-axis">{n}</text></g>)}<path d={linePath(studies.rsi,studyStart,studyEnd,x,ry)} fill="none" stroke="#34c77d" strokeWidth="1.5"/></g>}
      {macdOn&&<g><line className="radar-chart-boundary" x1={left} x2={right} y1={macdTop} y2={macdTop}/><text x={left+4} y={macdTop+13} className="radar-chart-axis">MACD 12, 26, 9</text><line x1={left} x2={right} y1={my(0)} y2={my(0)} className="radar-chart-grid radar-grid-horizontal"/><text x={right+8} y={my(0)+4} className="radar-chart-axis">0</text>{studies.macd.histogram.slice(studyStart,studyEnd).map((v,i)=>v===null?null:<rect key={i} x={x(i)-candleWidth/2} y={Math.min(my(v),my(0))} width={candleWidth} height={Math.max(1,Math.abs(my(v)-my(0)))} fill={v>=0?up:down} opacity=".7"/>)}<path d={linePath(studies.macd.line,studyStart,studyEnd,x,my)} stroke="#60a5fa" fill="none"/><path d={linePath(studies.macd.signal,studyStart,studyEnd,x,my)} stroke="#f59e0b" fill="none"/></g>}
      {visualLast&&<><line x1={left} x2={right} y1={y(visualLast.close)} y2={y(visualLast.close)} stroke={tone(visualLast)} strokeDasharray="4 4" opacity=".8"/><rect x={right+2} y={y(visualLast.close)-10} width={width-right-4} height="21" rx="4" fill={tone(visualLast)}/><text x={right+7} y={y(visualLast.close)+4} fontSize="11" fontWeight="650" fill={isLightColor(tone(visualLast))?"#10141c":"#fff"}>{axisLabel(visualLast.close)}</text></>}
      {cursor&&active&&<g pointerEvents="none"><line className="radar-chart-crosshair" x1={x(selectedIndex)} x2={x(selectedIndex)} y1={top} y2={finalBottom}/>{cursor.y<=priceBottom&&<><line className="radar-chart-crosshair" x1={left} x2={right} y1={cursor.y} y2={cursor.y}/><rect x={right+2} y={cursor.y-10} width={width-right-4} height="21" rx="3" fill="var(--chart-label-bg)"/><text x={right+7} y={cursor.y+4} fontSize="11" fill="var(--chart-label-text)">{axisLabel(yPrice(cursor.y))}</text></>}<rect x={Math.max(left,Math.min(right-110,x(selectedIndex)-55))} y={height-25} width="110" height="22" rx="3" fill="var(--chart-label-bg)"/><text x={Math.max(left,Math.min(right-110,x(selectedIndex)-55))+55} y={height-11} fontSize="10" textAnchor="middle" fill="var(--chart-label-text)">{timeFormatter.format(new Date(active.timestamp))}</text></g>}
     </svg>}
    </div>
    </div>
    <div className="radar-chart-footer">
     {rangeControls}
     <div className="radar-chart-toolgroup" aria-label="Chart navigation" role="group"><button aria-label="Pan to older candles" disabled={view.end<=1} onClick={()=>shift(-Math.max(1,Math.round(visible.length/3)))}>←</button><button aria-label="Pan to newer candles" disabled={view.end===source.length} onClick={()=>shift(Math.max(1,Math.round(visible.length/3)))}>→</button><button aria-label="Zoom out" disabled={view.slots>=source.length} onClick={()=>zoom(-1)}>−</button><button aria-label="Zoom in" disabled={view.slots<=8} onClick={()=>zoom(1)}>+</button><button disabled={!source.length} onClick={fit}>Fit all</button><button aria-pressed={anchor===null} disabled={!source.length} onClick={reset}>Latest</button></div>
     <div className="radar-chart-toolgroup radar-chart-axis-controls"><label className="radar-chart-select">Scale <select aria-label="Price scale" value={axis} onChange={e=>setAxis(e.target.value as Axis)}><option value="linear">Linear</option><option value="log">Log</option><option value="percent">Percent</option></select></label><label className="radar-chart-select"><select aria-label="Chart time zone" value={zone} onChange={e=>setZone(e.target.value as Zone)}><option value="Africa/Nairobi">EAT</option><option value="UTC">UTC</option><option value="America/New_York">New York</option></select></label></div>
     <span className="radar-chart-footer-meta muted">{visible.length}/{source.length} observed bars · {preset&&!replay?preset+" loaded range · ":""}{replay?"Historical replay · ":""}Gaps omitted · {tz}</span>
    </div>
   </div>
   {!embedded&&Array.from({length:(arrangements.find(a=>a[0]===arrangement)?.[2]??1)-1},(_,i)=><RadarComparisonPane key={i} index={i} configuration={comparisons[i]??{symbol:"",interval:""}} onChange={value=>setComparisons(old=>Array.from({length:Math.max(old.length,i+1)},(_,n)=>n===i?value:old[n]??{symbol:"",interval:""}))} primary={{symbol,interval:canonicalInterval(interval),bars,historyBars,sourceStatus,volumeUnit}} appearance={appearance}/>)}
   </div>
   {showSymbols&&!embedded&&<ChartSymbolPanel symbol={symbol} onClose={()=>setShowSymbols(false)} cryptoQuotes={cryptoQuotes} quoteNow={quoteNow}/>}
  </div>
  {footerStatus&&<div className="radar-chart-footer-status">{footerStatus}</div>}
 </section>;
}


function RadarComparisonPane({index,configuration,onChange,primary,appearance}:{index:number;configuration:Comparison;onChange:(value:Comparison)=>void;primary:{symbol:string;interval:string;bars:ChartBar[];historyBars:ChartBar[];sourceStatus?:string;volumeUnit:string};appearance:ChartAppearance}){
 const symbol=configuration.symbol||primary.symbol;
 const interval=validChartInterval(symbol,configuration.interval||primary.interval)?configuration.interval||primary.interval:validCryptoPair(symbol)?"1m":"1d";
 const linked=symbol===primary.symbol&&interval===primary.interval;
 const [draft,setDraft]=useState<string|null>(null),[error,setError]=useState(""),[version,setVersion]=useState(0);
 const [snapshot,setSnapshot]=useState<{key:string;bars:ChartBar[];message:string}|null>(null);
 const requestKey=symbol+":"+interval+":"+version;
 useEffect(()=>{
  if(linked)return;
  const controller=new AbortController();
  const url=validCryptoPair(symbol)?"/api/crypto/market?"+new URLSearchParams({symbol,interval}):"/api/market/chart?"+new URLSearchParams({symbol,interval,range:"recent"});
  async function load(){
   try{const response=await fetch(url,{signal:controller.signal,cache:"no-store"});const data=await response.json();const raw=validCryptoPair(symbol)?data.chart?.bars:data.bars;
    const loaded=Array.isArray(raw)?parseBars(raw.map(b=>({t:b.timestamp,o:b.open,h:b.high,l:b.low,c:b.close,v:b.volume}))):[];
    if(!controller.signal.aborted)setSnapshot({key:requestKey,bars:loaded,message:loaded.length?"Snapshot · "+new Date(loaded.at(-1)!.timestamp).toLocaleString("en-GB",{timeZone:"Africa/Nairobi"})+" EAT":data.reason??data.chart?.error??"No verified observations"});
   }catch{if(!controller.signal.aborted)setSnapshot({key:requestKey,bars:[],message:"Snapshot unavailable"});}
  }
  void load();return()=>controller.abort();
 },[linked,symbol,interval,requestKey]);
 const actual=linked?primary.bars:snapshot?.key===requestKey?snapshot.bars:[];
 const status=linked?primary.sourceStatus??"Linked to primary feed":snapshot?.key===requestKey?snapshot.message:"Loading snapshot…";
 const intervals=validCryptoPair(symbol)?cryptoIntervals:chartGroups.flatMap(g=>[...g.items]);
 return <div className="radar-comparison-pane">
  <form className="radar-comparison-controls" onSubmit={e=>{e.preventDefault();const next=(draft??symbol).trim().toUpperCase().replace(/^(BTC|ETH|SOL|AVAX)-USD$/,"$1/USD");if(!validChartSymbol(next)){setError("Enter a stock ticker or supported crypto pair.");return;}setError("");setDraft(null);onChange({symbol:next,interval:validChartInterval(next,interval)?interval:validCryptoPair(next)?"1m":"1d"});}}>
   <span className="radar-compare-index" style={{background:appearance.up}}>0{index+2}</span><input aria-label={"Chart "+(index+2)+" symbol"} value={draft??symbol} onChange={e=>setDraft(e.target.value)} maxLength={14}/><button type="submit">Apply</button><select aria-label={"Chart "+(index+2)+" interval"} value={interval} onChange={e=>onChange({symbol:configuration.symbol,interval:e.target.value})}>{intervals.map(i=><option key={i} value={i}>{i}</option>)}</select><button type="button" onClick={()=>{setDraft(null);setError("");onChange({symbol:"",interval:""});}}>Link primary</button>{!linked&&<button type="button" onClick={()=>setVersion(v=>v+1)}>Refresh</button>}{error&&<span role="alert" className="text-xs">{error}</span>}
  </form>
  <RadarPriceChart key={symbol+":"+interval} bars={actual} historyBars={linked?primary.historyBars:actual} symbol={symbol} interval={interval} sourceStatus={status} volumeUnit={validCryptoPair(symbol)?symbol.split("/")[0]:"shares"} embedded paneId={String(index+2)} sharedAppearance={appearance}/>
 </div>;
}
