"use client";
import { TerminalDropdown } from "./terminal-dropdown";
import { ChartIndicatorDialog } from "./chart-indicator-dialog";
import { chartPanels, type ChartPanel } from "./chart-research-panel";

import Link from "next/link";
import {ChartGlossary,ChartLabel,ChartTerm,chartGlossaryExplanation} from "./copilot/glossary";
import {ChartAlertEditor,useChartPriceAlerts} from "./chart-price-alerts";
import type {FormingMinute} from "../lib/market/forming-minute";
import type {Observation} from "../lib/market/chart-price-alerts";
import {ChartPaperLedger} from "./chart-paper-ledger";
import {calmChartDomain,type Bounds} from "../lib/market/calm-chart-domain";
import {useEffect,useId,useMemo,useRef,useState} from "react";
import type {PointerEvent as ReactPointerEvent,ReactNode,CSSProperties} from "react";
import type {CryptoQuote} from "../lib/market/crypto-market";
import {useChartHistory} from "./use-chart-history";
import {extendedBar,sessionBands,sessionLineRuns} from "../lib/market/stock-chart-session";
import {useChartMap} from "./use-chart-map";
import {mapInterval,mapDate,mergeMapBars,sessionVwap,currentLevels,visibleMapLevels} from "../lib/market/chart-map";
import {ChartQuoteStrip} from "./chart-quote-info";
import type {ChartQuoteInfo} from "../lib/market/chart-quote-info";
import {dragPriceAxis,type PriceAxisBounds} from "../lib/market/price-axis-drag";
import {ChartCommandIcon} from "./chart-command-icon";
import type {ChartBar} from "../lib/market/chart-intervals";
import {analyzeChart,candlePatternHistory} from "../lib/market/chart-analysis";
import {placeLabels,textWidth} from "../lib/market/label-layout";
import {marketStructure,liquidityHunts} from "../lib/market/market-structure";
import {chartGeometry,chartPrice,chartChange,chartPriceDomain,defaultChartSlots,futureChartWindow,moveFutureChartWindow,latestChartViewport,zoomChartWindow,type ChartViewport} from "../lib/market/chart-viewport";
import {sma,ema,rsi,bollinger,macd,heikinAshi,rangeCount,drawingChange,fibLevelPrice,parseDrawings,chartCsv,drawingKinds,type Drawing,type DrawingKind,type ChartPoint,type ChartRange,type Value} from "../lib/market/chart-tools";
import {ChartSymbolPanel,ChartSymbolSearch} from "./chart-symbol-panel";
import {ChartAppearanceMenu,ChartArrangementMenu,ChartSaveMenu} from "./chart-layout-controls";
import {arrangements,canonicalInterval,defaultAppearance,isLightColor,parseChartSettings,preferencesKey,validChartSymbol,validChartInterval,type ChartAppearance,type ChartSettings,type Arrangement,type Comparison,type ChartView} from "../lib/market/chart-layouts";
import {validCryptoPair,cryptoIntervals} from "../lib/market/crypto-market";
import {chartGroups,parseBars} from "../lib/market/chart-intervals";
import {computeHtfSweepCisd,htfChoicesFor,validHtfChoice} from "../lib/market/htf-sweep-cisd";
import {useClosedBars} from "./use-closed-bars";
import {HtfCisdMarks,HtfCisdDashboard,HtfCandlePanel,intervalSeconds} from "./htf-cisd-overlay";
import {marketSessionState} from "../lib/studio/market-session";
import {useTallScreen} from "./use-tall-screen";
import {joinFlat} from "../lib/market/join-flat";
import {momentumKind,momentumKinds,priceTicks,readableRange,stepPath,volumeTop} from "../lib/market/chart-steps";
import {useEngineHistory} from "./use-engine-history";

const patternCode:Record<string,string>={"Doji":"D","Hammer":"H","Shooting Star":"SS","Bullish Engulfing":"BE","Bearish Engulfing":"BE","Morning Star":"MS","Evening Star":"ES"};
const modes=[["candles","Candles"],["bars","OHLC bars"],["line","Line"],["area","Area"],["heikin","Heikin-Ashi"]] as const;
type Mode=typeof modes[number][0];
const structureKinds:readonly string[]=["Bullish FVG","Bearish FVG","Bullish order block","Bearish order block"];
const noBars:ChartBar[]=[];
const studyNames:Record<string,string>={
 sma20:"Simple Moving Average (SMA 20)",ema20:"Exponential Moving Average (EMA 20)",
 ema50:"Exponential Moving Average (EMA 50)",bollinger:"Bollinger Bands (20, 2)",
 rsi:"Relative Strength Index (RSI 14)",macd:"Moving Average Convergence Divergence (MACD 12, 26, 9)",
};
const indicators=[["sma20","SMA 20","#60a5fa"],["ema20","EMA 20","#34c77d"],["ema50","EMA 50","#dca34e"],["bollinger","Bollinger 20, 2","#34d399"],["rsi","RSI 14","#34c77d"],["macd","MACD 12, 26, 9","#60a5fa"],["smc","Structure: BoS, CHoCH, sweeps","#a78bfa"],["hunt","Liquidity hunt (sweep & reclaim)","#38bdf8"],["patterns","Candlestick patterns","#f59e0b"],["htfcisd","HTF Sweep + CISD","#38bdf8"]] as const;
type Indicator=typeof indicators[number][0];
/** Candle width in pixels, from the buttons under a tall chart. */
const candleSizes=[[17,"Wide candles"],[24,"Wider candles"],[38,"Widest candles"]] as const;
const compactCount=(n:number)=>new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:1,minimumFractionDigits:0}).format(n);
type Tool="crosshair"|DrawingKind;
type Axis="linear"|"log"|"percent";
type Zone="Africa/Nairobi"|"UTC"|"America/New_York";
type Replay={bars:ChartBar[];position:number;playing:boolean};
const toolWords:Record<Tool,string>={crosshair:"Cross",trend:"Line",horizontal:"Level",vertical:"Marker",rectangle:"Zone",measure:"Measure",fib:"Fib",text:"Text"};
const toolNames:Record<Tool,string>={crosshair:"Pan / crosshair",trend:"Trend line",horizontal:"Horizontal level",vertical:"Vertical marker",rectangle:"Price zone",measure:"Measure",fib:"Fibonacci",text:"Text annotation"};
const vol=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:8});
const linePath=(values:Value[],start:number,end:number,x:(i:number)=>number,y:(v:number)=>number)=>{let drawing=false;return values.slice(start,end).map((v,i)=>{if(v===null){drawing=false;return "";}const point=(drawing?"L":"M")+x(i)+" "+y(v);drawing=true;return point;}).join(" ");};

const endOf=(bar:ChartBar)=>bar.through??bar.timestamp;
/** The whole loaded chart in miniature, with a window around the candles on screen. */
function ChartStrip({bars,start,size}:{bars:ChartBar[];start:number;size:number}){
 const line=useMemo(()=>{
  const every=Math.max(1,Math.ceil(bars.length/240)),some=bars.filter((_,i)=>i%every===0||i===bars.length-1);
  const closes=some.map(b=>b.close),low=Math.min(...closes),span=Math.max(...closes)-low||1;
  return some.map((b,i)=>(i/(some.length-1)*600).toFixed(1)+","+(60-(b.close-low)/span*46).toFixed(1)).join(" ");
 },[bars]);
 const at=(i:number)=>i/bars.length*100+"%";
 return <><svg viewBox="0 0 600 72" preserveAspectRatio="none" aria-hidden="true"><polygon points={"0,72 "+line+" 600,72"} fill="currentColor" opacity=".35"/><polyline points={line} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/></svg><i aria-hidden="true" style={{left:at(start),width:at(size)}}/></>;
}

export function RadarPriceChart({bars,symbol,interval,volumeUnit="shares",volumeLabel="Volume",preset=null,sourceStatus,historyBars=bars,intervalControls,intervalSettings,rangeControls,footerStatus,cryptoQuotes,quoteNow,embedded=false,sharedAppearance,paneId="",viewConfig,priceOnly=false,compactStock=false,minimal=false,loading=false,onRetry,fullWorkspace=false,referenceWorkspace=false,legend,adjusted,onToggleAdjustment,clockLabel,activePanel,onTogglePanel,now, candleLive=false,referenceQuote,referenceLabel,officialClose=false,quoteInfo,extendedHours,alertObservation,forming,headline,partialFrom}:{headline?:ReactNode;/** From this moment on, share counts are still incomplete. */partialFrom?:number;bars:ChartBar[];symbol:string;interval:string;volumeUnit?:string;volumeLabel?:string;preset?:ChartRange|null;sourceStatus?:string;historyBars?:ChartBar[];intervalControls?:ReactNode;intervalSettings?:ReactNode;rangeControls?:ReactNode;footerStatus?:ReactNode;cryptoQuotes?:readonly CryptoQuote[];quoteNow?:number;embedded?:boolean;sharedAppearance?:ChartAppearance;paneId?:string;viewConfig?:Pick<ChartView,"range"|"count">;priceOnly?:boolean;compactStock?:boolean;minimal?:boolean;loading?:boolean;onRetry?:()=>void;fullWorkspace?:boolean;referenceWorkspace?:boolean;legend?:ReactNode;adjusted?:boolean;onToggleAdjustment?:()=>void;clockLabel?:string;activePanel?:ChartPanel|null;onTogglePanel?:(panel:ChartPanel)=>void;now?:number;candleLive?:boolean;referenceQuote?:number;referenceLabel?:string;officialClose?:boolean;quoteInfo?:ChartQuoteInfo|null;extendedHours?:ReactNode;alertObservation?:Observation;forming?:FormingMinute|null}) {
 const tall=useTallScreen()&&fullWorkspace&&!embedded;
 const host=useRef<HTMLDivElement>(null),id=useId().replace(/:/g,"");
 const drag=useRef<{x:number;moved:boolean;y?:number;bounds?:{minT:number;maxT:number;axis:Axis;height:number}}|null>(null),drawingStart=useRef<ChartPoint|null>(null);
 const lastTap=useRef<{time:number;x:number;y:number}|null>(null);
 const touchPoints=useRef(new Map<number,{x:number;y:number}>()),pinchDistance=useRef<number|null>(null);
 const [dimensions,setDimensions]=useState({width:640,height:460});
 const [mobileDrawings,setMobileDrawings]=useState(!fullWorkspace);
 const [savedMode,setMode]=useState<Mode>("candles"),[showVolume,setShowVolume]=useState(true);
 const [count,setCount]=useState<number|null>(null),[viewport,setViewport]=useState<ChartViewport>(latestChartViewport);
 const anchor=viewport.anchor;
 const [cursor,setCursor]=useState<{index:number;y:number}|null>(null);
 const [savedIndicators,setSelected]=useState<Indicator[]>([]),[indicatorOpen,setIndicatorOpen]=useState(false);
 const [axis,setAxis]=useState<Axis>("linear"),[zone,setZone]=useState<Zone>("Africa/Nairobi");
 const [manualPrice,setManualPrice]=useState<(PriceAxisBounds&{axis:Axis})|null>(null);
 const axisGesture=useRef<{start:number;height:number;bounds:PriceAxisBounds;axis:Axis}|null>(null);
 const [showSymbols,setShowSymbols]=useState(false),[focused,setFocused]=useState(false),[showDrawings,setShowDrawings]=useState(true);
 const sideVisible=onTogglePanel ? activePanel != null : showSymbols;
 const toggleSide=()=>setShowSymbols(v=>!v);
 const [tool,setTool]=useState<Tool>("crosshair"),[drawings,setDrawings]=useState<Drawing[]>([]),[draft,setDraft]=useState<Drawing|null>(null),[textDraft,setTextDraft]=useState<{point:ChartPoint;x:number;y:number}|null>(null),[storageReady,setStorageReady]=useState(false);
 const textInput=useRef<HTMLInputElement>(null);
 const [htfCollapsed,setHtfCollapsed]=useState<boolean|null>(null);
 const [htfChosen,setHtfChosen]=useState<number|null>(null);
 useEffect(()=>{const frame=requestAnimationFrame(()=>{try{const raw=Number(localStorage.getItem("radar.htf.minutes"));if(raw>0)setHtfChosen(raw);}catch{}});return()=>cancelAnimationFrame(frame);},[]);
 const chooseHtf=(minutes:number|null)=>{setHtfChosen(minutes);try{if(minutes===null)localStorage.removeItem("radar.htf.minutes");else localStorage.setItem("radar.htf.minutes",String(minutes));}catch{}};
 // The chart grabs focus on the same click that opens the note box, so focus the box just after that click.
 useEffect(()=>{if(!textDraft)return;const timer=setTimeout(()=>textInput.current?.focus(),80);return()=>clearTimeout(timer);},[textDraft]);
 const [candleSize,setCandleSize]=useState<number|null>(null);
 useEffect(()=>{const frame=requestAnimationFrame(()=>{try{const saved=Number(localStorage.getItem("radar.chart.candle-size"));if(candleSizes.some(([size])=>size===saved))setCandleSize(saved);}catch{}});return()=>cancelAnimationFrame(frame);},[]);
 const chooseCandleSize=(size:number)=>{setCandleSize(size);setCount(null);setCursor(null);try{localStorage.setItem("radar.chart.candle-size",String(size));}catch{}};
 const [goTo,setGoTo]=useState("");
 const [alertLevel,setAlertLevel]=useState<number|null>(null);
 const [liveDomain,setLiveDomain]=useState<{scope:string;bounds:Bounds}|null>(null);
 const [compactToolbar,setCompactToolbar]=useState(false);
 useEffect(()=>{const query=window.matchMedia("(max-width:1279px)"),update=()=>setCompactToolbar(query.matches);const id=requestAnimationFrame(update);query.addEventListener("change",update);return()=>{cancelAnimationFrame(id);query.removeEventListener("change",update);};},[]);
 const [paperOpen,setPaperOpen]=useState(false),[legendOpen,setLegendOpen]=useState(false),[magnet,setMagnet]=useState(false),[keepDrawing,setKeepDrawing]=useState(true),[locked,setLocked]=useState(false);
 const [momentumOn,setMomentumOn]=useState(true),[joinOn,setJoinOn]=useState(true);
 const [vwapOn,setVwapOn]=useState(true),[levelsOn,setLevelsOn]=useState(true);
 const [hiddenIndicators,setHiddenIndicators]=useState<Indicator[]>([]);
 const [redo,setRedo]=useState<Drawing[]>([]),[replay,setReplay]=useState<Replay|null>(null);
 const [localAppearance,setAppearance]=useState(defaultAppearance),[arrangement,setArrangement]=useState<Arrangement>("single"),[comparisons,setComparisons]=useState<Comparison[]>([]);
 const alerts=useChartPriceAlerts(symbol,alertObservation,now,fullWorkspace&&!replay);
 const triggered=alerts.filter(rule=>rule.triggered);
 const appearance=sharedAppearance??localAppearance;
 const up=appearance.up,down=appearance.down,stock=!validCryptoPair(symbol);
 const extended=(bar:ChartBar)=>extendedBar(bar,interval,stock);
 const tone=(bar:ChartBar)=>extended(bar)&&!fullWorkspace?"#8793a4":bar.close>=bar.open?up:down;
 const mode=priceOnly||minimal?"candles":savedMode;
 const hideStudies=validCryptoPair(symbol)&&(interval.endsWith("s")||interval.endsWith("T")||interval.toLowerCase().includes("tick"));
 const selected=priceOnly||hideStudies?[]:savedIndicators.filter(key=>!hiddenIndicators.includes(key));
 const volumeVisible=!priceOnly&&(minimal||showVolume);
 const settings=useMemo<ChartSettings>(()=>({mode:savedMode,indicators:savedIndicators,volume:showVolume,axis,zone,appearance:localAppearance,arrangement,comparisons,showSymbols,vwap:vwapOn,keyLevels:levelsOn,momentum:momentumOn,joinFlat:joinOn}),[savedMode,savedIndicators,showVolume,axis,zone,localAppearance,arrangement,comparisons,showSymbols,vwapOn,levelsOn,momentumOn,joinOn]);
 const settingsKey=embedded?preferencesKey+":pane:"+paneId:preferencesKey;
 const storageKey="radar.chart.drawings.v1:"+symbol+":"+interval+(embedded?":"+paneId:"");
 const chartView:ChartView={symbol,interval:canonicalInterval(interval),preset,range:viewConfig?.range??"recent",count:viewConfig?.count};
 const chartStyle={"--chart-bg":appearance.background==="auto"?(fullWorkspace?"var(--bg)":"var(--panel)"):appearance.background,"--chart-pane":appearance.background==="auto"?"var(--pane)":`color-mix(in srgb,${appearance.background} 93%,${isLightColor(appearance.background)?"#000":"#fff"})`,"--chart-grid-color":appearance.grid==="auto"?"var(--line)":appearance.grid,"--chart-grid-opacity":appearance.gridOpacity/100,"--chart-axis-color":appearance.background==="auto"?"var(--sub)":isLightColor(appearance.background)?"#49556b":"#aab5c7","--chart-crosshair":appearance.crosshair==="auto"?"var(--chart-axis-color)":appearance.crosshair,"--chart-line":appearance.line,"--chart-label-bg":appearance.background==="auto"?"var(--ink)":isLightColor(appearance.background)?"#182131":"#e0e7f1","--chart-label-text":appearance.background==="auto"?"var(--panel)":isLightColor(appearance.background)?"#ffffff":"#111827"} as CSSProperties;
 useEffect(()=>{
  const frame=requestAnimationFrame(()=>{try{setDrawings(parseDrawings(JSON.parse(localStorage.getItem(storageKey)??"[]")));const saved=localStorage.getItem(settingsKey);const p=parseChartSettings(JSON.parse(saved??"{}"));
   setMode(p.mode);setSelected(p.indicators);setVwapOn(p.vwap);setLevelsOn(p.keyLevels);setMomentumOn(p.momentum);setJoinOn(p.joinFlat);setShowVolume(p.volume);setAxis(p.axis);setZone(p.zone);setAppearance(p.appearance);setArrangement(p.arrangement);setComparisons(p.comparisons);setShowSymbols(!embedded&&saved!==null&&p.showSymbols);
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

 const paged=useChartHistory(symbol,canonicalInterval(interval),adjusted===false?"raw":"split",historyBars,fullWorkspace&&!embedded&&!replay);
 const rawSource=useMemo(()=>replay?replay.bars.slice(0,replay.position):paged.bars,[replay,paged.bars]);
 // Quiet minutes are joined into readable candles here, so drawing, studies and panning all see the same candles.
 const joining=fullWorkspace&&joinOn&&(mode==="candles"||mode==="bars")&&/^\d+(?:s|m|h|d|w|mo)$/.test(interval);
 const joined=useMemo(()=>(list:ChartBar[])=>joining?joinFlat(list,(a,b)=>extendedBar(a,interval,stock)!==extendedBar(b,interval,stock)):null,[joining,interval,stock]);
 const source=useMemo(()=>joined(rawSource)?.bars??rawSource,[joined,rawSource]);
 // Include loaded history preceding the visible selection for indicator warm-up.
 // The current minute is provisional; studies see completed provider/trade bars only.
 const completedKey=fullWorkspace&&!replay&&interval==="1m"&&now!==undefined?JSON.stringify(rawSource.filter(bar=>Date.parse(bar.timestamp)<Math.floor(now/60000)*60000)):null;
 const completed=useMemo(()=>completedKey===null?null:JSON.parse(completedKey) as ChartBar[],[completedKey]);
 const studyRaw=completed??rawSource;
 const studyBars=useMemo(()=>joined(studyRaw)?.bars??studyRaw,[joined,studyRaw]);
 const mapEnabled=fullWorkspace&&!priceOnly&&!replay&&mapInterval(interval);
 const mapReading=useChartMap(symbol,interval,adjusted===false?"raw":"split",mapEnabled);
 const mapStep=Number(interval.slice(0,-1))*60000;
 const mapThrough=now===undefined?undefined:Math.floor(now/mapStep)*mapStep;
 const mapBars=useMemo(()=>mapReading?mergeMapBars(mapReading.bars,studyRaw.filter(b=>mapDate(b.timestamp,!stock)===mapReading.date&&(mapThrough===undefined||Date.parse(b.timestamp)+mapStep<=mapThrough))):[],[mapReading,studyRaw,stock,mapThrough,mapStep]);
 const vwap=useMemo(()=>mapReading?sessionVwap(mapBars,mapReading.date,!stock):null,[mapBars,mapReading,stock]);
 const sourceOffset=Math.max(0,studyBars.length-source.length);
 const closes=useMemo(()=>studyBars.map(b=>b.close),[studyBars]);
 const studies=useMemo(()=>({sma20:sma(closes,20),ema20:ema(closes,20),ema50:ema(closes,50),bollinger:bollinger(closes),rsi:rsi(closes),macd:macd(closes)}),[closes]);
 const smc=useMemo(()=>analyzeChart(studyBars,!interval.endsWith("T")),[studyBars,interval]);
 const structure=useMemo(()=>marketStructure(studyBars).drawings,[studyBars]);
 const patternsWanted=selected.includes("patterns");
 const patternBars=patternsWanted?studyBars:noBars;
 const patternHistory=useMemo(()=>candlePatternHistory(patternBars),[patternBars]);
 const htfOn=selected.includes("htfcisd");
 const htfSeconds=intervalSeconds(interval);
 const engineHistory=useEngineHistory(symbol,canonicalInterval(interval),adjusted===false?"raw":"split",studyRaw,htfOn&&fullWorkspace&&!replay);
 // The strategy judges finished candles only: the newest intraday candle is still moving with every trade.
 const htfBars=useClosedBars(htfOn?engineHistory.bars:noBars,htfSeconds*1000,htfOn&&now!==undefined&&htfSeconds<86400&&!interval.endsWith("T")?now:undefined),htfPrefix=htfOn?engineHistory.prefix:0;
 const htfRaw=useMemo(()=>computeHtfSweepCisd(htfBars,htfSeconds,{htfMinutes:validHtfChoice(htfChosen,htfSeconds)}),[htfBars,htfSeconds,htfChosen]);
 const htfOptions=htfChoicesFor(htfSeconds);
 const htf=htfOn?htfRaw:null;
 const hunts=useMemo(()=>liquidityHunts(studyBars),[studyBars]);
 const display=useMemo(()=>mode==="heikin"?heikinAshi(source):source,[mode,source]);
 const liveBar=!replay&&forming&&mode!=="heikin"?forming.bar:null;
 const renderedRaw=useMemo(()=>liveBar?(rawSource.at(-1)?.timestamp===liveBar.timestamp?[...rawSource.slice(0,-1),liveBar]:Date.parse(rawSource.at(-1)?.timestamp??"")<Date.parse(liveBar.timestamp)||!rawSource.length?[...rawSource,liveBar]:rawSource):rawSource,[rawSource,liveBar]);
 const renderedJoin=useMemo(()=>joined(renderedRaw),[joined,renderedRaw]);
 const rendered=renderedJoin?.bars??renderedRaw;
 const renderedVisual=liveBar?rendered:display;
 const rsiOn=selected.includes("rsi"),macdOn=selected.includes("macd"),smcOn=selected.includes("smc"),huntOn=selected.includes("hunt"),patternsOn=selected.includes("patterns");
 const structureEvents=smc.events.filter(event=>structureKinds.includes(event.kind));
 const visibleEvents=smcOn?structureEvents:[];
 const fastInterval=interval.endsWith("s")||interval.toLowerCase().includes("tick");
 const area=chartGeometry(dimensions.width,dimensions.height,volumeVisible,Number(rsiOn)+Number(macdOn),fastInterval,fullWorkspace);
 const {width,height,left,finalBottom}=area,right=tall?width-100:area.right;
 const steps=fullWorkspace&&momentumOn&&!priceOnly&&!hideStudies&&height>=300;
 const stepsHeight=steps?(tall?204:Math.round(Math.max(54,Math.min(120,height*.16)))):0,readoutHeight=tall?56:0;
 const top=area.top+stepsHeight+readoutHeight,volumePane=fullWorkspace&&volumeVisible?(tall?196:Math.round(Math.max(54,Math.min(140,height*.17)))):0;
 const [paneRatios,setPaneRatios]=useState({rsi:.12,macd:.12});
 useEffect(()=>{const frame=requestAnimationFrame(()=>{try{const raw=JSON.parse(localStorage.getItem("radar.chart.pane-ratios")??"null");if(raw&&Number.isFinite(raw.rsi)&&Number.isFinite(raw.macd)&&raw.rsi>=.08&&raw.macd>=.08&&raw.rsi+raw.macd<=.3)setPaneRatios(raw);}catch{}});return()=>cancelAnimationFrame(frame);},[]);
 const paneHeight=(key:"rsi"|"macd")=>fullWorkspace?Math.floor((finalBottom-top)*paneRatios[key]):area.indicatorHeight;
 const rsiHeight=paneHeight("rsi"),macdHeight=paneHeight("macd");
 const volumeBottom=fullWorkspace?finalBottom-(rsiOn?rsiHeight:0)-(macdOn?macdHeight:0):area.volumeBottom;
 const priceBottom=fullWorkspace?volumeBottom-volumePane:area.priceBottom;
 const resizePane=(key:"rsi"|"macd",ratio:number)=>setPaneRatios(old=>{const other=key==="rsi"?"macd":"rsi";const next={...old,[key]:Math.max(.08,Math.min(.3-old[other],ratio))};try{localStorage.setItem("radar.chart.pane-ratios",JSON.stringify(next));}catch{}return next;});
 const [paneGesture,setPaneGesture]=useState<{key:"rsi"|"macd";start:number;ratio:number}|null>(null);
 // The Sweep CISD panel of bigger candles needs its own fixed strip on the right.
 const htfOpen=htfCollapsed===null?!tall&&width>=700&&(!fullWorkspace||height>=900):!htfCollapsed;
 const htfReserve=htfOn&&fullWorkspace&&!replay&&width>=700&&anchor===null&&(!tall||htfOpen)?232:0;
 const gap=fullWorkspace?(htfReserve?3:tall?1:3):0;
 const candleSpace=candleSize??(tall?24:width<600?12:17);
 const slotsFor=(size:number)=>Math.max(8,Math.floor((right-left-htfReserve)/size-gap));
 const defaultSlots=defaultChartSlots(area.capacity,fastInterval);
 const visibleCount=count??(fullWorkspace?Math.min(Math.max(8,rendered.length),preset&&!replay&&interval!=="1m"?Math.min(rangeCount(source,preset),slotsFor(8)):slotsFor(candleSpace)):preset&&!replay?Math.max(1,rangeCount(source,preset)):Math.min(defaultSlots,replay?source.length:bars.length||source.length));
 const view=futureChartWindow(rendered,viewport,visibleCount,fullWorkspace&&!replay),visible=view.bars,visual=renderedVisual.slice(view.start,view.end);
 const first=visible[0],last=visible.at(-1),visualLast=visual.at(-1);
 const selectedIndex=cursor?Math.min(cursor.index,visible.length-1):visible.length-1;
 const active=visible[selectedIndex],studyStart=view.start+sourceOffset,studyEnd=view.end+sourceOffset;
 const huntMarks=(()=>{
  if(!huntOn||!visible.length)return [];
  const position=new Map(visible.map((bar,i)=>[bar.timestamp,i])),first=Date.parse(visible[0].timestamp);
  return hunts.filter(h=>position.has(h.reclaim.timestamp)).slice(-12).map(h=>({...h,at:position.get(h.reclaim.timestamp)!,fromAt:position.get(h.swing.timestamp)??(Date.parse(h.swing.timestamp)<first?-1:0)}));
 })();
 const structureLines=(()=>{
  if(!smcOn||!visible.length)return [];
  const first=Date.parse(visible[0].timestamp),last=Date.parse(visible.at(-1)!.timestamp);
  const position=new Map(visible.map((bar,i)=>[bar.timestamp,i]));
  return structure.filter(d=>Date.parse(d.to.timestamp)>=first&&Date.parse(d.from.timestamp)<=last).slice(-14).map(d=>({...d,fromAt:position.get(d.from.timestamp)??(Date.parse(d.from.timestamp)<first?-1:visible.length),toAt:position.get(d.to.timestamp)??(Date.parse(d.to.timestamp)>last?visible.length:-1)}));
 })();
 const patternMarks=(()=>{
  if(!patternsOn||!visible.length)return [];
  const position=new Map(visible.map((bar,i)=>[bar.timestamp,i])),byBar=new Map<number,(typeof patternHistory)[number]>();
  // One mark per candle; a directional pattern outranks a doji on the same candle.
  for(const event of patternHistory){const at=position.get(event.timestamp);if(at===undefined)continue;const held=byBar.get(at);if(!held||held.direction==="neutral")byBar.set(at,event);}
  return [...byBar.entries()].sort((a,b)=>a[0]-b[0]).slice(-80).map(([at,event])=>({at,event,bar:visible[at]}));
 })();
 const plottedEvents=visibleEvents.filter(event=>visible.some(bar=>bar.timestamp===event.timestamp)).sort((a,b)=>a.timestamp.localeCompare(b.timestamp)).slice(-3);
 // Momentum needs 34 candles of warm-up before the first one on screen.
 const warmUp=fullWorkspace&&!embedded&&!replay&&momentumOn&&source.length>0&&source.length<view.slots+34&&paged.canLoad&&!paged.loading&&!paged.error;
 useEffect(()=>{if(!warmUp)return;const timer=setTimeout(()=>void paged.loadOlder(),400);return()=>clearTimeout(timer);},[warmUp,paged]);
 const shift=(delta:number)=>{
  setCursor(null);setCount(old=>old??view.slots);
  if(delta<0&&view.start+delta<=Math.max(8,Math.round(view.slots/4))&&paged.canLoad&&!replay)void paged.loadOlder();
  setViewport(old=>moveFutureChartWindow(source,old,view.slots,delta,fullWorkspace&&!replay));
 };
 const zoom=(direction:number)=>{setCursor(null);setCount(zoomChartWindow(view.slots,direction,source.length)||null);};
 const reset=()=>{setManualPrice(null);setLiveDomain(null);setCount(null);setViewport(latestChartViewport);setCursor(null);};
 const fit=()=>{setCount(source.length||null);setViewport(latestChartViewport);setCursor(null);};
 useEffect(()=>{const node=host.current;if(!node)return;const wheel=(event:WheelEvent)=>{if(!source.length)return;event.preventDefault();setCursor(null);if(event.shiftKey||Math.abs(event.deltaX)>Math.abs(event.deltaY)){shift(Math.sign(event.deltaX||event.deltaY)*Math.max(1,Math.round(view.slots/12)));}else if(event.deltaY)setCount(old=>zoomChartWindow(old??view.slots,event.deltaY<0?1:-1,source.length)||null);};node.addEventListener("wheel",wheel,{passive:false});return()=>node.removeEventListener("wheel",wheel);});
 const toggleIndicator=(value:Indicator)=>setSelected(old=>old.includes(value)?old.filter(v=>v!==value):[...old,value]);
 const selectTool=(value:Tool)=>{drawingStart.current=null;setDraft(null);setTextDraft(null);setTool(value);};
 const addDrawing=(d:Drawing)=>{if(locked)return;setDrawings(old=>[...old,d].slice(-100));setRedo([]);if(!keepDrawing)selectTool("crosshair");};
 const undo=()=>{if(locked)return;const last=drawings.at(-1);if(last){setRedo(old=>[...old,last]);setDrawings(old=>old.slice(0,-1));}};
 const redoDrawing=()=>{if(locked)return;const next=redo.at(-1);if(next){setDrawings(old=>[...old,next].slice(-100));setRedo(old=>old.slice(0,-1));}};
 const startReplay=()=>{if(bars.length<2)return;selectTool("crosshair");setReplay({bars:bars.map(b=>({...b})),position:Math.max(1,Math.floor(bars.length*.25)),playing:false});reset();};
 const endReplay=()=>{setReplay(null);reset();};
 const exportCsv=()=>{const url=URL.createObjectURL(new Blob([chartCsv(source)],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=symbol.replace("/","-")+"-"+interval.replace(/[^A-Za-z0-9]/g,"")+"-ohlcv.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const exportSvg=()=>{const svg=host.current?.querySelector("svg");if(!svg)return;
  const copy=svg.cloneNode(true) as SVGSVGElement,css=getComputedStyle(svg);
  copy.setAttribute("xmlns","http://www.w3.org/2000/svg");copy.setAttribute("width",String(dimensions.width));copy.setAttribute("height",String(dimensions.height));
  copy.setAttribute("style",["--line","--sub","--ink","--panel","--accent","--chart-bg","--chart-grid-color","--chart-grid-opacity","--chart-axis-color","--chart-crosshair","--chart-label-bg","--chart-label-text","--chart-line"].map(k=>k+":"+css.getPropertyValue(k)).join(";")+";font-family:Arial,sans-serif");
  const style=document.createElementNS("http://www.w3.org/2000/svg","style");style.textContent=".radar-chart-grid{stroke:var(--chart-grid-color);stroke-opacity:var(--chart-grid-opacity);stroke-width:1;stroke-dasharray:1 3}svg[data-grid=horizontal] .radar-grid-vertical,svg[data-grid=vertical] .radar-grid-horizontal,svg[data-grid=none] .radar-chart-grid{display:none}.radar-chart-boundary{fill:none;stroke:var(--line);stroke-width:1}.radar-chart-axis{font-size:11px;fill:var(--chart-axis-color)}.radar-chart-crosshair{stroke:var(--chart-crosshair);stroke-dasharray:4 4;opacity:.7}";
  const background=document.createElementNS("http://www.w3.org/2000/svg","rect");background.setAttribute("width","100%");background.setAttribute("height","100%");background.setAttribute("fill","var(--chart-bg)");
  copy.prepend(style,background);const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:"image/svg+xml"}));
  const a=document.createElement("a");a.href=url;a.download=symbol.replace("/","-")+"-"+interval.replace(/[^A-Za-z0-9]/g,"")+".svg";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const pinchGap=()=>{const [a,b]=Array.from(touchPoints.current.values());return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;};

 const overlaySeries:{label:string;values:Value[];color:string;dash?:string}[]=[];
 for(const [key,label,color] of indicators){
  if(!selected.includes(key))continue;
  if(key==="sma20"||key==="ema20"||key==="ema50")overlaySeries.push({label,values:studies[key],color});
  if(key==="bollinger")overlaySeries.push({label:"BB upper",values:studies.bollinger.upper,color,dash:"4 3"},{label:"BB middle",values:studies.bollinger.middle,color},{label:"BB lower",values:studies.bollinger.lower,color,dash:"4 3"});
 }
 const sessionReference=fullWorkspace&&officialClose&&!replay&&anchor===null&&referenceQuote!==undefined&&visualLast&&Math.abs(referenceQuote-visualLast.close)>0.00001?referenceQuote:null;
 const scaleBars=visual.length?visual:display.slice(-Math.min(view.slots,display.length));
 const readable=fullWorkspace&&scaleBars.length?readableRange(scaleBars):null;
 const requested=chartPriceDomain(readable?[{...scaleBars[0],...readable}]:scaleBars,interval);
 const calmScope=fullWorkspace&&!replay&&anchor===null&&!officialClose&&now!==undefined&&visual.length>0?[symbol,interval,mode,axis,preset,view.slots].join(":"):null;
 const actual=readable??{low:visual.length?Math.min(...visual.map(b=>b.low)):requested.low,high:visual.length?Math.max(...visual.map(b=>b.high)):requested.high};
 const domain=calmScope?calmChartDomain(liveDomain?.scope===calmScope?liveDomain.bounds:null,requested,actual):requested;
 const domainLow=domain.low,domainHigh=domain.high;
 useEffect(()=>{
  const frame=requestAnimationFrame(()=>setLiveDomain(old=>!calmScope?null:old?.scope===calmScope&&old.bounds.low===domainLow&&old.bounds.high===domainHigh?old:{scope:calmScope,bounds:{low:domainLow,high:domainHigh}}));
  return()=>cancelAnimationFrame(frame);
 },[calmScope,domainLow,domainHigh]);
 const lo=readable?readable.low:scaleBars.length?Math.min(...scaleBars.map(b=>b.low)):0;
 const min=axis==="log"?Math.max(lo*.0001,Math.min(domain.low,sessionReference??domain.low),1e-12):Math.min(domain.low,sessionReference??domain.low),max=Math.max(domain.high,sessionReference??domain.high);
 const transform=(n:number)=>axis==="log"?Math.log(Math.max(n,1e-12)):n;
 const manual=manualPrice?.axis===axis?manualPrice:null;
 const minT=manual?.minT??transform(min),maxT=manual?.maxT??transform(max);
 const inPricePane=(value:number)=>y(value)>=top&&y(value)<=priceBottom;
 const y=(n:number)=>top+(maxT-transform(n))/(maxT-minT)*(priceBottom-top);
 const yPrice=(py:number)=>{const v=maxT-(py-top)/(priceBottom-top)*(maxT-minT);return axis==="log"?Math.exp(v):v;};
 const axisLabel=(n:number)=>{
  if(axis==="percent"&&first)return (n/first.close*100-100).toFixed(2)+"%";
  const digits=compactStock && n<1?4:2;
  return compactStock?n.toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits}):chartPrice(n);
 };
 const mapCurrent=mapReading&&last&&mapDate(last.timestamp,!stock)===mapReading.date;
 const mapLevels=useMemo(()=>mapReading?[...mapReading.previous,...currentLevels(mapBars,mapReading.date,!stock,mapThrough??Date.parse(mapReading.asOf),mapStep)]:[],[mapReading,mapBars,stock,mapThrough,mapStep]);
 const plottedLevels=mapEnabled&&levelsOn&&mapCurrent?mapLevels.filter(level=>inPricePane(level.price)):[];
 const shownLevels=visualLast?visibleMapLevels(plottedLevels,visualLast.close,y,top,priceBottom,sessionReference!==null?[y(sessionReference)]:[]):[];
 const vwapValue=mapCurrent&&active&&vwap?vwap.values.get(Date.parse(endOf(active)))??(active===last&&vwap.values.size&&Math.max(...vwap.values.keys())<=Date.parse(endOf(active))?vwap.value:null):null;
 // The Sweep CISD HTF candle panel sits in empty space right of the last bar, as on TradingView.
 const htfPanel=Boolean(htf&&htfReserve&&visible.length);
 const step=(right-left-htfReserve)/(view.slots+gap),x=(i:number)=>left+(i+view.leadingBlank+.5)*step;
 // Structure and liquidity-hunt words collide on busy charts: newest labels win, older overlapping words are hidden (lines stay).
 const shownLabels=placeLabels([
  ...huntMarks.slice().reverse().map(h=>{const bar=visible[h.at],up=h.direction==="up",tip=up?y(bar.low)+8:y(bar.high)-8;return {key:"hunt"+h.reclaim.timestamp,x:x(h.at),y:Math.max(top+10,Math.min(priceBottom-4,up?tip+20:tip-12)),width:textWidth("Sweep ↑")};}),
  ...structureLines.slice().reverse().map(d=>{const x1=d.fromAt<0?left:x(d.fromAt),x2=d.toAt>=visible.length?right:x(d.toAt);return {key:"st"+d.kind+d.from.timestamp+d.to.timestamp,x:(x1+x2)/2,y:y(d.price)+(d.direction==="bullish"?-4:11),width:textWidth(d.kind)};}),
 ]);
 const indexAt=(px:number)=>Math.floor((px-left)/step)-view.leadingBlank;
 const candleWidth=Math.min(fullWorkspace?52:18,Math.max(1,step*(fullWorkspace?.8:.9)));
 const late=(bar:ChartBar)=>partialFrom!==undefined&&!replay&&Date.parse(bar.timestamp)>=partialFrom;
 const maxVol=fullWorkspace?volumeTop(visible.map(b=>b.volume)):Math.max(1e-12,...visible.map(b=>b.volume)),volumeHeight=Math.max(1,fullWorkspace?volumePane-(tall?68:30):volumeBottom-priceBottom-20);
 const lateAt=visible.findIndex(late);
 const histogram=studies.macd.histogram,stepValues=steps?visible.map((_,i)=>histogram[studyStart+i]??null):[];
 const stepHigh=Math.max(0,...stepValues.map(v=>v??0)),stepLow=Math.min(0,...stepValues.map(v=>v??0)),stepsTop=tall?52:26,stepsRoom=stepsHeight-stepsTop-(tall?12:6);
 const stepUnit=stepsRoom/(stepHigh-stepLow||1),stepFloor=stepsTop+stepHigh*stepUnit;
 // The newest minute is still forming and has no finished momentum yet, so the words describe the last finished step.
 const activeKind=steps?momentumKind(histogram,studyStart+selectedIndex)??(selectedIndex===visible.length-1?momentumKind(histogram,studyStart+selectedIndex-1):null):null;
 const extreme=(up:boolean)=>visible.reduce((best,bar,i)=>(up?bar.high>visible[best].high:bar.low<visible[best].low)?i:best,0);
 const ticks=Math.max(2,Math.floor((right-left)/120));
 const labels=visible.length?[...new Set(Array.from({length:ticks},(_,i)=>Math.round(i*(Math.max(0,visible.length-1))/(ticks-1))))]:[];
 const gridCount=Math.max(2,Math.floor((priceBottom-top)/65));
 // Round prices on the tall chart; other scales keep evenly spaced lines.
 const roundTicks=tall&&axis==="linear"&&Number.isFinite(maxT-minT)&&maxT>minT?priceTicks(minT,maxT,Math.max(3,Math.round((priceBottom-top)/90))):null;
 const tz=zone==="Africa/Nairobi"?"EAT":zone==="America/New_York"?"New York":"UTC";
 const time=new Intl.DateTimeFormat("en-GB",{timeZone:zone,day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
 const day=new Intl.DateTimeFormat("en-GB",{timeZone:zone,year:"numeric",month:"numeric",day:"numeric"});
 const sameDate=first&&last&&day.format(new Date(first.timestamp))===day.format(new Date(last.timestamp));
 const timeFormatter=new Intl.DateTimeFormat("en-GB",sameDate?{timeZone:zone,hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}:{timeZone:zone,day:"numeric",month:"short",...(interval.endsWith("d")?{}:{hour:"2-digit",minute:"2-digit",hourCycle:"h23"})});
 const shortClock=new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23",...(fastInterval?{second:"2-digit"}:{})});
 const shortDay=new Intl.DateTimeFormat("en-GB",{timeZone:zone,day:"numeric",month:"short"});
 const crossTime=new Intl.DateTimeFormat("en-GB",{timeZone:zone,weekday:"short",day:"2-digit",month:"short",year:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 const spanLabel=(bar:ChartBar)=>/(?:d|w|mo)$/.test(interval)?shortDay.format(new Date(bar.timestamp))+(bar.through?" to "+shortDay.format(new Date(bar.through)):""):shortClock.format(new Date(bar.timestamp))+(bar.through?" to "+shortClock.format(new Date(bar.through)):"");
 const tickLabel=(i:number)=>{const t=new Date(visible[i].timestamp);return /(?:d|w|mo)$/.test(interval)||i>0&&day.format(t)!==day.format(new Date(visible[i-1].timestamp))?shortDay.format(t):shortClock.format(t);};
 const activeDelta=active&&selectedIndex>0?active.close-visible[selectedIndex-1].close:active?active.close-active.open:null;
 const basePrice=active&&selectedIndex>0?visible[selectedIndex-1].close:active?.open;
 const timeStep=interval.endsWith("m")?Number(interval.slice(0,-1))*60_000:interval.endsWith("h")?Number(interval.slice(0,-1))*3_600_000:interval.endsWith("s")?Number(interval.slice(0,-1))*1000:0;
 const remaining=now!==undefined&&visualLast&&candleLive&&!replay&&anchor===null&&timeStep>0?Math.ceil((Date.parse(visualLast.timestamp)+timeStep-now)/1000):0;
 const countdown=remaining>0&&remaining<=timeStep/1000?String(Math.floor(remaining/60)).padStart(2,"0")+":"+String(remaining%60).padStart(2,"0"):null;
 const chosenValue=(key:Indicator)=>key==="sma20"||key==="ema20"||key==="ema50"?studies[key][studyStart+selectedIndex]:key==="rsi"?studies.rsi[studyStart+selectedIndex]:key==="macd"?studies.macd.line[studyStart+selectedIndex]:key==="bollinger"?studies.bollinger.middle[studyStart+selectedIndex]:null;
 const position=(e:ReactPointerEvent<SVGSVGElement>)=>{const r=e.currentTarget.getBoundingClientRect();return {px:(e.clientX-r.left)*width/r.width,py:(e.clientY-r.top)*height/r.height};};
 const drawingPoint=(px:number,py:number):ChartPoint|null=>{if(!visible.length||indexAt(px)<0||indexAt(px)>=visible.length)return null;const idx=Math.max(0,Math.min(visible.length-1,indexAt(px)));const value=Math.max(0,yPrice(Math.max(top,Math.min(priceBottom,py)))),b=visible[idx];const snapped=magnet?[b.open,b.high,b.low,b.close].reduce((best,v)=>Math.abs(v-value)<Math.abs(best-value)?v:best,b.close):value;return {timestamp:b.timestamp,price:snapped};};
 const pointX=(p:ChartPoint)=>{const stamp=Date.parse(p.timestamp);if(stamp<Date.parse(source[0]?.timestamp??""))return x(-1-view.start);let i=source.findIndex(b=>Date.parse(b.timestamp)>=stamp);if(i<0)i=source.length;return x(i-view.start);};
 const drawingNode=(d:Drawing,key:number|string)=>{
  const xa=pointX(d.a),xb=pointX(d.b),ya=y(d.a.price),yb=y(d.b.price),color="#80b9cf";
  const change=drawingChange(d.a.price,d.b.price);
  return <g key={key} stroke={color} fill="none" strokeWidth="1.5" pointerEvents="none">
   {d.kind==="text"?<text x={xa} y={ya} fill={color} stroke="var(--chart-bg)" strokeWidth="3" paintOrder="stroke" fontSize="12">{d.text}</text>:d.kind==="horizontal"?<><line x1={left} x2={right} y1={ya} y2={ya} strokeDasharray="5 3"/><text x={right-8} y={ya-5} textAnchor="end" fill={color} stroke="none" fontSize="11">{chartPrice(d.a.price)}</text></>:d.kind==="vertical"?<line x1={xa} x2={xa} y1={top} y2={priceBottom} strokeDasharray="5 3"/>:d.kind==="rectangle"?<rect x={Math.min(xa,xb)} y={Math.min(ya,yb)} width={Math.abs(xb-xa)} height={Math.abs(yb-ya)} fill={color} fillOpacity=".14"/>:d.kind==="fib"?[0,.236,.382,.5,.618,.786,1].map(level=>{const levelPrice=fibLevelPrice(d.a.price,d.b.price,level),py=y(levelPrice);return <g key={level}><line x1={Math.min(xa,xb)} x2={Math.max(xa,xb)} y1={py} y2={py}/><text x={Math.min(xa,xb)+5} y={py-4} fill={color} stroke="none" fontSize="10">{(level*100).toFixed(1)}% · {chartPrice(levelPrice)}</text></g>;}):<><line x1={xa} y1={ya} x2={xb} y2={yb} strokeDasharray={d.kind==="measure"?"4 3":undefined}/><circle cx={xa} cy={ya} r="3" fill={color}/><circle cx={xb} cy={yb} r="3" fill={color}/>{d.kind==="measure"&&<text x={(xa+xb)/2} y={Math.min(ya,yb)-8} fill={color} stroke="none" textAnchor="middle" fontSize="11">{change.difference>=0?"+":""}{change.difference.toFixed(4)} · {change.percent===null?"n/a":change.percent.toFixed(2)+"%"} </text>}</>}
  </g>;
 };
 const rsiTop=volumeBottom,macdTop=volumeBottom+(rsiOn?rsiHeight:0);
 const ry=(n:number)=>rsiTop+17+(100-n)/100*(rsiHeight-23);
 const macdValues=[...studies.macd.line.slice(studyStart,studyEnd),...studies.macd.signal.slice(studyStart,studyEnd),...studies.macd.histogram.slice(studyStart,studyEnd)].filter((v):v is number=>v!==null);
 const macdMax=Math.max(.0000001,...macdValues.map(Math.abs)),my=(v:number)=>macdTop+macdHeight/2-v/macdMax*(macdHeight/2-18);
 const plotRefId=id+"price";

 const styleCommands=<>
    <label className="radar-chart-select"><ChartCommandIcon name="candles"/><select aria-label="Chart style" disabled={priceOnly} value={mode} onChange={e=>setMode(e.target.value as Mode)}>{modes.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    <button disabled={priceOnly} aria-pressed={volumeVisible} onClick={()=>setShowVolume(v=>!v)}><ChartCommandIcon name="volume"/><span className="radar-command-label">Volume</span></button>
    <button disabled={priceOnly||hideStudies} aria-expanded={!priceOnly&&indicatorOpen} onClick={()=>setIndicatorOpen(v=>!v)}><ChartCommandIcon name="indicator"/><span className="radar-command-label">Indicators {selected.length?("("+selected.length+")"):""}</span></button>
 </>;
 const extraCommands=<>
    <button aria-pressed={!!replay} disabled={!replay&&bars.length<2} onClick={()=>replay?endReplay():startReplay()}><ChartCommandIcon name="replay"/><span className="radar-command-label">Replay</span></button>
    {!embedded&&<><ChartArrangementMenu value={arrangement} onChange={setArrangement} appearance={appearance}/><ChartAppearanceMenu appearance={appearance} onChange={setAppearance}/><ChartSaveMenu settings={settings} view={chartView} ready={storageReady}/><button aria-pressed={sideVisible} onClick={toggleSide}><ChartCommandIcon name="symbols"/>Symbols</button></>}
    <details className="radar-command-menu"><summary><ChartCommandIcon name="export"/>Export</summary><div><button disabled={!source.length} onClick={exportCsv} title={volumeLabel==="Trade volume"?"Download quote-midpoint OHLC and executed trade volume":"Download actual loaded OHLCV data"}>CSV</button><button disabled={!source.length} onClick={exportSvg} title="Save chart as SVG image">Save image</button></div></details>
    <button aria-pressed={focused} aria-label={focused?"Exit focus":"Focus chart"} onClick={()=>setFocused(v=>!v)}><ChartCommandIcon name="focus"/>{focused?"Exit focus":"Focus"}</button>
 </>;
 const changeArrangement=()=>setArrangement(old=>old==="single"?"columns":"single");
 const chartStyleSelect=<TerminalDropdown showChevron={false} label="Chart type" value={mode} onChange={setMode} disabled={priceOnly}
   options={modes.map(([value,label])=>({value,label,icon:<ChartCommandIcon name={value}/> ,group:value==="line"||value==="area"?"Line and area":"Price bars"})).sort((a,b)=>a.group===b.group?0:a.group==="Price bars"?-1:1)}>
   <ChartCommandIcon name={mode}/>
 </TerminalDropdown>;
 const timezoneSelect=<label>Time zone <select aria-label="Chart time zone" value={zone} onChange={e=>setZone(e.target.value as Zone)}><option value="Africa/Nairobi">EAT</option><option value="UTC">UTC</option><option value="America/New_York">New York</option></select></label>;
 const navigationMenu=<><button onClick={fit} disabled={!source.length}>Fit all observations</button><button onClick={reset} disabled={!source.length}>Latest observation</button><button onClick={()=>shift(-Math.max(1,Math.round(view.slots/3)))}>Pan left</button><button onClick={()=>shift(Math.max(1,Math.round(view.slots/3)))}>Pan right</button><button onClick={()=>zoom(-1)}>Zoom out</button>{fullWorkspace&&<button aria-pressed={joinOn} onClick={()=>setJoinOn(v=>!v)}>No flat candles: {joinOn?"on":"off"}</button>}{onToggleAdjustment&&<button aria-pressed={adjusted} onClick={onToggleAdjustment}>Split adjustment: {adjusted?"on":"off"}</button>}{timezoneSelect}{intervalSettings}</>;
 const compactCommands=<>
  <ChartSaveMenu compact settings={settings} view={chartView} ready={storageReady}><ChartArrangementMenu value={arrangement} onChange={setArrangement} appearance={appearance}/></ChartSaveMenu>

  <ChartAppearanceMenu compact appearance={appearance} onChange={setAppearance}>{navigationMenu}</ChartAppearanceMenu>
  <button title="Toggle browser fullscreen" aria-label="Toggle browser fullscreen" onClick={async ()=>{
    if(document.fullscreenElement){await document.exitFullscreen();return;}
    const panel=host.current?.closest<HTMLElement>(".radar-chart-panel");
    if(panel?.requestFullscreen){try{await panel.requestFullscreen();return;}catch{}}
    setFocused(v=>!v);
  }}><ChartCommandIcon name="focus"/></button>
  <details className="radar-command-menu radar-snapshot-menu"><summary aria-label="Snapshot and export" title="Snapshot"><ChartCommandIcon name="snapshot"/></summary><div><button disabled={!source.length} onClick={exportSvg}>Save image</button><button disabled={!source.length} onClick={exportCsv}>CSV</button></div></details>
 </>;
 return <section data-full-workspace={fullWorkspace||undefined} data-tall={tall||undefined} className={"radar-chart-surface"+(embedded?" radar-chart-embedded":"")+(focused?" radar-chart-focused":"")} aria-label={symbol+" chart workspace"} data-mobile-drawings={mobileDrawings}>
  {fullWorkspace?<div className="radar-chart-tools radar-chart-main-tools radar-compact-toolbar" role="toolbar" aria-label="Chart toolbar">
   <div className="radar-chart-command-leading"><Link className="radar-exit-chart" href={symbol.includes("/")?"/crypto/"+symbol.replace("/","-"):"/stocks/"+encodeURIComponent(symbol)} aria-label="Exit chart" title="Exit chart">‹</Link><ChartSymbolSearch symbol={symbol} compact/><button className="radar-compare" title="Toggle comparison layout" aria-label="Toggle comparison layout" onClick={changeArrangement}><ChartCommandIcon name="plus"/>{referenceWorkspace&&<span className="chart-reference-tool-label">Compare</span>}</button><i className="radar-tool-separator"/>{intervalControls}<i className="radar-tool-separator"/>{chartStyleSelect}<i className="radar-tool-separator"/>
   <button disabled={priceOnly||hideStudies} aria-expanded={indicatorOpen} onClick={()=>setIndicatorOpen(v=>!v)} title="Indicators" aria-label="Indicators"><ChartCommandIcon name="indicator"/><span className="radar-command-label">Indicators</span></button><i className="radar-tool-separator"/>
   {referenceWorkspace&&<details className="radar-command-menu chart-reference-drawings"><summary aria-label="Drawing tools menu"><ChartCommandIcon name="trend"/><span>Drawings</span></summary><div>{(["crosshair","trend","horizontal","fib","vertical","rectangle","measure","text"] as Tool[]).map(t=><button key={t} aria-label={"Select "+toolNames[t]} aria-pressed={tool===t} disabled={t!=="crosshair"&&(!source.length||!!replay||locked)} onClick={event=>{selectTool(t);const menu=event.currentTarget.closest("details");if(menu)menu.open=false;}}><ChartCommandIcon name={t}/>{toolNames[t]}</button>)}</div></details>}
   <button aria-label="Alert" title="Create price alert" disabled={!last||!!replay} onClick={()=>{if(last)setAlertLevel(last.close);}}><ChartCommandIcon name="alert"/><span className="radar-command-label">Alert</span></button>
   <button aria-pressed={!!replay} disabled={!replay&&bars.length<2} onClick={()=>replay?endReplay():startReplay()} title="Replay" aria-label="Replay"><ChartCommandIcon name="replay"/><span className="radar-command-label">Replay</span></button><i className="radar-tool-separator"/>
   <button title="Undo drawing" aria-label="Undo drawing" disabled={locked||!drawings.length} onClick={undo}><ChartCommandIcon name="undo"/></button><button title="Redo drawing" aria-label="Redo drawing" disabled={locked||!redo.length} onClick={redoDrawing}><ChartCommandIcon name="redo"/></button></div>
   {!(compactToolbar||tall)&&<div className="radar-compact-right">{compactCommands}</div>}
   {(compactToolbar||tall)&&<details className="radar-command-menu radar-compact-overflow"><summary aria-label="More chart tools">⋯</summary><div>{compactCommands}
   {onTogglePanel&&<div className="radar-mobile-panel-actions" aria-label="Research panels">{chartPanels.slice(tall?0:2).map(([key,label,icon])=><button key={key} aria-expanded={activePanel===key} onClick={event=>{const menu=event.currentTarget.closest("details");if(menu)menu.open=false;onTogglePanel(key);}}><ChartCommandIcon name={icon}/>{label}</button>)}</div>}<button onClick={()=>setMobileDrawings(v=>!v)}>{mobileDrawings?"Hide drawing tools":"Show drawing tools"}</button><button onClick={()=>replay?endReplay():startReplay()} disabled={!replay&&bars.length<2}>Replay</button><button disabled={!drawings.length||locked} onClick={undo}>Undo</button><button disabled={!redo.length||locked} onClick={redoDrawing}>Redo</button></div></details>}
  </div>:<div className="radar-chart-tools radar-chart-main-tools">
   <div className="radar-chart-command-leading">{fullWorkspace&&<Link href={symbol.includes("/")?"/crypto-markets":"/market-analysis"} aria-label="Back to markets" title="Back to markets" className="radar-chart-back">‹</Link>}{!embedded&&<ChartSymbolSearch symbol={symbol} compact/>}{fullWorkspace&&<button className="radar-compare" title="Compare symbols" aria-label="Compare symbols" onClick={()=>setArrangement(old=>old==="single"?"columns":"single")}>＋</button>}{intervalControls}</div>
   {!minimal&&<div className="radar-chart-toolgroup radar-chart-command-actions" role="group" aria-label="Chart style">
    <div className="radar-inline-styles">{styleCommands}</div>{fullWorkspace&&<div className="radar-chart-primary-actions"><Link href="/notifications" aria-label="Alerts" title="Alerts"><ChartCommandIcon name="alert"/><span className="radar-command-label">Alerts</span></Link><button aria-label="Undo drawing" title="Undo drawing" disabled={!drawings.length} onClick={undo}><ChartCommandIcon name="undo"/></button><button aria-label="Redo drawing" title="Redo drawing" disabled={!redo.length} onClick={redoDrawing}><ChartCommandIcon name="redo"/></button></div>}
    {compactStock&&<div className="radar-inline-tools">{extraCommands}</div>}
    <details className="radar-command-menu radar-more-tools"><summary aria-label="More chart tools">⋯</summary><div>
    {compactStock&&<div className="radar-mobile-styles">{styleCommands}</div>}
    <div className="radar-overflow-tools">{extraCommands}</div>
    <button className="radar-mobile-drawing-toggle" aria-label={mobileDrawings?"Hide drawing tools":"Show drawing tools"} title={mobileDrawings?"Hide drawing tools":"Show drawing tools"} aria-pressed={mobileDrawings} onClick={()=>setMobileDrawings(value=>!value)}>{mobileDrawings?"Hide drawing tools":"Show drawing tools"}</button>
    </div></details>
   </div>}
  </div>}
  {tall&&headline}
  {fullWorkspace&&!priceOnly&&!hideStudies&&indicatorOpen&&<ChartIndicatorDialog footer={<details className="radar-legend-glossary"><summary aria-label="Chart glossary" title="Chart glossary">Glossary</summary><div><ChartGlossary/></div></details>} onClose={()=>setIndicatorOpen(false)} onClear={()=>{setSelected([]);setMomentumOn(false);setVwapOn(false);setLevelsOn(false);}} studies={[
    {name:"Volume",category:"Volume",active:volumeVisible,toggle:()=>setShowVolume(v=>!v)},
    {name:"Momentum steps",category:"Oscillators",description:"MACD 12, 26, 9 as steps, above the candles. Describes the past, not the future.",active:momentumOn,toggle:()=>setMomentumOn(v=>!v)},
    ...indicators.map(([key,name,color])=>({
      name:studyNames[key]??name,color,active:savedIndicators.includes(key),toggle:()=>toggleIndicator(key),group:key==="htfcisd"?"Strategies" as const:key==="smc"||key==="hunt"||key==="patterns"?"Patterns" as const:"Indicators" as const,
      category:key==="sma20"||key==="ema20"||key==="ema50"?"Moving averages":key==="rsi"||key==="macd"?"Oscillators":key==="bollinger"?"Volatility":"Patterns",
      description:key==="smc"||key==="hunt"||key==="patterns"?"Drawing only. Tested on our data and performed no better than random.":key==="htfcisd"?"Modelled observations. Statistics are model outputs.":undefined,
    })),
    ...(mapEnabled?[
      {name:"VWAP",category:"Overlays",active:vwapOn,toggle:()=>setVwapOn(v=>!v)},
      {name:"Key levels",category:"Overlays",active:levelsOn,toggle:()=>setLevelsOn(v=>!v)},
    ]:[]),
  ]}/>}
  {hideStudies&&!fullWorkspace&&<p className="muted text-xs">Indicators hidden below 1 minute; select 1m or higher.</p>}{!fullWorkspace&&!priceOnly&&!hideStudies&&indicatorOpen&&<div className="radar-indicator-picker" role="group" aria-label="Indicators"><button aria-pressed={volumeVisible} onClick={()=>setShowVolume(v=>!v)}><ChartCommandIcon name="volume"/>Volume</button><details><summary>Indicators</summary><p>Describes the past, not the future.</p>{indicators.filter(([key])=>key!=="smc"&&key!=="hunt"&&key!=="patterns").map(([key,label,color])=><button key={key} aria-pressed={selected.includes(key)} onClick={()=>toggleIndicator(key)}><span style={{background:color}}/>{label}</button>)}</details><details><summary>Pattern drawings</summary>{indicators.filter(([key])=>key==="smc"||key==="hunt"||key==="patterns").map(([key,label,color])=><button key={key} aria-pressed={selected.includes(key)} onClick={()=>toggleIndicator(key)}><span style={{background:color}}/>{label}<small>Drawing only. Tested on our data: no better than random.</small></button>)}</details>{mapEnabled&&<><button aria-pressed={vwapOn} onClick={()=>setVwapOn(v=>!v)}><span style={{background:"#36b9d2"}}/>VWAP</button><button aria-pressed={levelsOn} onClick={()=>setLevelsOn(v=>!v)}><span style={{background:"#94a3b8"}}/>Key levels</button></>}<button onClick={()=>{setSelected([]);setVwapOn(false);setLevelsOn(false);}}>Clear indicators</button><span className="muted">Calculated from available closes; insufficient history stays blank.</span></div>}
  {replay&&<div className="radar-replay" role="group" aria-label="Historical replay"><strong>HISTORICAL REPLAY</strong><button onClick={()=>setReplay(old=>old?{...old,playing:!old.playing&&old.position<old.bars.length}:old)} disabled={replay.position>=replay.bars.length}>{replay.playing?"Pause":"Play"}</button><button onClick={()=>setReplay(old=>old?{...old,position:Math.min(old.bars.length,old.position+1),playing:false}:old)} disabled={replay.position>=replay.bars.length}>Step</button><label>Bar <input type="range" min={1} max={replay.bars.length} value={replay.position} onChange={e=>{setReplay(old=>old?{...old,position:Number(e.target.value),playing:false}:old);reset();}}/></label><span>{replay.position}/{replay.bars.length} · {time.format(new Date(replay.bars[replay.position-1].timestamp))}</span><button onClick={endReplay}>Return to current chart</button></div>}
  <div className="radar-chart-workbench" data-side={sideVisible&&!embedded}>
   <div className="radar-chart-mosaic" data-layout={embedded||priceOnly?"single":arrangement}>
   <div className="radar-chart-center" style={fullWorkspace?{"--steps-height":stepsHeight+"px","--volume-top":priceBottom+"px"} as CSSProperties:undefined}>
    {fullWorkspace?<div className="radar-chart-overlay-legend">
     <div className="radar-chart-inset-legend">{legend??<strong>{symbol} · {interval}</strong>}{active&&<span className="radar-candle-readout" style={{color:tone(active)}} title={forming&&endOf(active)===forming.bar.timestamp?"Provisional "+forming.kind+" OHLC; provider history replaces at minute close":"Observed candle OHLC; change from preceding observation"}>{forming&&endOf(active)===forming.bar.timestamp?"Indicative · ":""}O {chartPrice(active.open)} H {chartPrice(active.high)} L {chartPrice(active.low)} C {chartPrice(active.close)}{activeDelta!==null&&basePrice&&<span> {activeDelta>=0?"+":"−"}{chartChange(activeDelta,active.close)} ({activeDelta>=0?"+":"−"}{Math.abs(activeDelta/basePrice*100).toFixed(2)}%)</span>}</span>}{!active&&!loading&&<span className="muted">Unavailable</span>}</div>
     {!replay&&<>{extendedHours}<ChartQuoteStrip quote={quoteInfo} now={now}/></>}{((volumeVisible&&active)||mapEnabled)&&<div className="radar-volume-legend radar-map-volume-row">{volumeVisible&&active&&<>Vol · {volumeUnit} <span style={{color:tone(active)}}>{vol(active.volume)}</span><button aria-label="Hide volume" title="Hide volume" onClick={()=>setShowVolume(false)}><ChartCommandIcon name="eye"/></button></>}{mapEnabled&&<span className="radar-map-legend">{vwapOn&&<span style={{color:"#ffbe0b"}} title={vwapValue==null&&stock?"VWAP starts at the 9:30 ET open (17:30 EAT in winter); pre-market trades are not included":vwap?.approximate?"Approximate: some bars lack provider VWAP":"Volume-weighted provider bars"}><ChartTerm term="VWAP">{stock?"VWAP":"VWAP (UTC day)"}</ChartTerm> {vwapValue==null?(stock?"from open":"—"):(vwap?.approximate?"≈ ":"")+chartPrice(vwapValue)}</span>}<span data-rvol={mapReading?.rvol==null||mapReading.rvol<1.5?"low":mapReading.rvol<=3?"medium":"high"} title={mapReading?.volumeAsOf?mapReading.source+" · cumulative through "+mapReading.volumeAsOf+" · 10 sessions at the same completed five-minute time":stock?"Relative volume starts 5 minutes after the 9:30 ET open; it compares today with the same time on the last 10 sessions":"Waiting for comparable session volume"}><ChartTerm term="Relative volume">RVol</ChartTerm> {mapCurrent&&mapReading?.rvol!=null?mapReading.rvol.toFixed(1)+"×"+(stock?" · delayed":""):"—"}</span></span>}</div>}
     {legendOpen&&savedIndicators.length>0&&!hideStudies&&!priceOnly&&<div className="radar-indicator-lines">{indicators.filter(([key])=>savedIndicators.includes(key)).map(([key,label,color])=><div key={key} style={{color}}><span><ChartLabel label={label}/> {(key==="smc"||key==="hunt"||key==="patterns")&&<small>Drawing only. Tested on our data: no better than random.</small>}{key==="patterns"&&<small> Key: D doji · H hammer · SS shooting star · BE engulfing · MS/ES morning/evening star.</small>} {key==="htfcisd"&&<small>Modelled signals, not advice or orders. Stats are a model, not a backtest.</small>}{key==="htfcisd"&&htfOptions.length>0&&<label className="radar-htf-choice"><span>Bigger candle</span> <select value={validHtfChoice(htfChosen,htfSeconds)??""} onChange={event=>chooseHtf(event.target.value===""?null:Number(event.target.value))} aria-label="Higher timeframe for Sweep CISD"><option value="">Auto</option>{htfOptions.map(choice=><option key={choice.minutes} value={choice.minutes}>{choice.label}</option>)}</select></label>} {hiddenIndicators.includes(key)?"Hidden":key==="bollinger"?[studies.bollinger.upper,studies.bollinger.middle,studies.bollinger.lower].map(v=>v[studyStart+selectedIndex]==null?"—":chartPrice(v[studyStart+selectedIndex]!)).join(" / "):key==="macd"?[studies.macd.line,studies.macd.signal,studies.macd.histogram].map(v=>v[studyStart+selectedIndex]==null?"—":v[studyStart+selectedIndex]!.toFixed(4)).join(" / "):chosenValue(key)==null?"":chartPrice(chosenValue(key)!)}</span><div className="radar-indicator-actions"><button aria-label={(hiddenIndicators.includes(key)?"Show ":"Hide ")+label} title="Toggle visibility" onClick={()=>setHiddenIndicators(old=>old.includes(key)?old.filter(k=>k!==key):[...old,key])}><ChartCommandIcon name={hiddenIndicators.includes(key)?"hidden":"eye"}/></button><button aria-label={label+" settings"} title="Indicator selection" onClick={()=>setIndicatorOpen(true)}><ChartCommandIcon name="appearance"/></button><button aria-label={"Remove "+label} title="Remove" onClick={()=>toggleIndicator(key)}>×</button></div></div>)}</div>}
     {!!savedIndicators.length&&!hideStudies&&!priceOnly&&<button className="radar-collapse-studies" title="Toggle indicator legend" aria-label="Toggle indicator legend" aria-expanded={legendOpen} onClick={()=>setLegendOpen(v=>!v)}>{savedIndicators.length} indicator{savedIndicators.length===1?"":"s"} {legendOpen?"▴":"▾"}</button>}
     {plottedEvents.length>0&&!hideStudies&&<div className="radar-context-terms">{[...new Set(plottedEvents.map(e=>e.kind))].map(label=><ChartLabel key={label} label={label}/>)}</div>}
     {hideStudies&&<span className="sr-only">Indicators hidden below 1 minute.</span>}
     {replay&&<span className="radar-chart-feed">Historical replay</span>}
    </div>:<>{legend&&<div className="radar-chart-inset-legend">{legend}</div>}
    <div className="radar-chart-readout">
     {!compactStock&&<strong>{symbol} <span className="muted">/ {interval.endsWith("m")?interval+"in":interval==="1d"?"1D":interval}</span></strong>}
     {sourceStatus&&(!compactStock||replay||fullWorkspace)&&<span className="radar-chart-feed">{replay?"Historical replay":sourceStatus}</span>}
     {active?<>{!compactStock&&<span className="radar-chart-readout-time">{time.format(new Date(active.timestamp))} {tz}</span>}<span>O <b>{chartPrice(active.open)}</b></span><span>H <b>{chartPrice(active.high)}</b></span><span>L <b>{chartPrice(active.low)}</b></span><span>C <b style={{color:tone(active)}}>{chartPrice(active.close)}</b></span>{!priceOnly&&<span>{volumeLabel==="Trade volume"?"Trade vol":"Vol"} <b>{vol(active.volume)}</b> {volumeUnit}</span>}</>:<span className="muted">{loading?"":"Price observations unavailable"}</span>}
     {mode==="heikin"&&<span className="muted">Heikin-Ashi visual · actual OHLC above</span>}
    </div>
    {selected.length>0&&<div className="radar-chart-studies">{overlaySeries.map(s=><span style={{color:s.color}} key={s.label}>{s.label} {s.values[studyStart+selectedIndex]==null?"Needs history":chartPrice(s.values[studyStart+selectedIndex]!)}</span>)}{rsiOn&&<span>RSI {studies.rsi[studyStart+selectedIndex]?.toFixed(2)??"Needs history"}</span>}{macdOn&&<span>MACD {studies.macd.line[studyStart+selectedIndex]?.toFixed(4)??"Needs history"}</span>}</div>}
    {tool!=="crosshair"&&<p className="radar-drawing-hint">Drag across the chart to draw {toolNames[tool].toLowerCase()}. For a level or marker, tap once. Drawings stay on this symbol and interval.</p>}</>}
    <div className="radar-chart-graph">
     {!minimal&&<div className="radar-chart-drawing-deck" role="group" aria-label="Chart drawing tools">
      {((fullWorkspace?["crosshair","trend","horizontal","fib","vertical","rectangle","measure","text"]:["crosshair",...drawingKinds]) as Tool[]).map(t=><button key={t} aria-label={toolNames[t]} aria-pressed={tool===t} disabled={t!=="crosshair"&&(!source.length||!!replay||locked)} title={toolNames[t]} onClick={()=>selectTool(t)}><ChartCommandIcon name={t}/>{tall&&<span aria-hidden="true">{toolWords[t]}</span>}</button>)}
      <div className="radar-chart-drawing-actions">{!fullWorkspace&&<><button title="Undo last drawing" aria-label="Undo drawing" disabled={!drawings.length} onClick={undo}><ChartCommandIcon name="undo"/></button><button title="Redo drawing" aria-label="Redo drawing" disabled={!redo.length} onClick={redoDrawing}><ChartCommandIcon name="redo"/></button></>}{fullWorkspace&&<><i className="radar-tool-separator"/><button title="Snap drawings to OHLC" aria-label="Magnet" aria-pressed={magnet} onClick={()=>setMagnet(v=>!v)}><ChartCommandIcon name="magnet"/></button><button title="Keep drawing" aria-label="Keep drawing" aria-pressed={keepDrawing} onClick={()=>setKeepDrawing(v=>!v)}><ChartCommandIcon name="keep"/></button><button title="Lock drawings" aria-label="Lock drawings" aria-pressed={locked} onClick={()=>{setLocked(v=>!v);selectTool("crosshair");}}><ChartCommandIcon name="lock"/></button></>}<button title={showDrawings?"Hide drawings":"Show drawings"} aria-label={showDrawings?"Hide drawings":"Show drawings"} onClick={()=>setShowDrawings(v=>!v)} aria-pressed={showDrawings}><ChartCommandIcon name={showDrawings?"eye":"hidden"}/></button><button title="Clear drawings" aria-label="Clear drawings" disabled={locked||!drawings.length} onClick={()=>{setRedo([...redo,...drawings.slice().reverse()]);setDrawings([]);}}><ChartCommandIcon name="trash"/></button></div>
     </div>}
    {tall&&<div className="chart-tall-controls">
     <label className="chart-tall-strip"><span className="sr-only">Slide to an earlier time</span>{rendered.length>1&&<ChartStrip bars={rendered} start={view.start} size={view.end-view.start}/>}<input type="range" min={0} max={Math.max(0,rendered.length-view.slots)} value={Math.min(view.start,Math.max(0,rendered.length-view.slots))} disabled={!!replay||rendered.length<=view.slots} onChange={e=>{const end=Number(e.target.value)+view.slots;setCursor(null);setCount(old=>old??view.slots);setViewport(end>=rendered.length?latestChartViewport:{anchor:rendered[end-1].timestamp,future:0});if(Number(e.target.value)<view.slots/4&&paged.canLoad)void paged.loadOlder();}}/></label>
     <button type="button" role="switch" aria-checked={joinOn} className="chart-tall-switch" onClick={()=>{setJoinOn(v=>!v);setCount(null);setViewport(latestChartViewport);setCursor(null);}} title="Joins quiet minutes until the candle has a body you can see. Prices are never changed."><i aria-hidden="true"/>No flat candles</button>
     <div className="chart-tall-sizes" role="group" aria-label="Candle width">{candleSizes.map(([size,label],i)=><button key={size} type="button" aria-label={label} title={label} aria-pressed={candleSpace===size&&count===null} onClick={()=>chooseCandleSize(size)}><svg width="40" height="40" viewBox="0 0 44 44" aria-hidden="true"><path d="M22 4V40" stroke="currentColor" strokeWidth="4" strokeLinecap="round"/><rect x={22-[6,10,16][i]} y="10" width={[12,20,32][i]} height="24" rx="4" fill="currentColor"/></svg></button>)}</div>
    </div>}
    <div ref={host} className="radar-chart-plot" data-fast={fastInterval?"true":"false"} data-panels={Number(rsiOn)+Number(macdOn)} style={chartStyle}>
     {!source.length?<div className="radar-chart-empty" role="status">{loading?<div className="radar-skeleton" aria-label="Loading chart"/>:<>Chart data unavailable. {onRetry&&<button className="control" onClick={onRetry}>Retry</button>}</>}</div>:<svg className="radar-chart-svg" data-drawing={tool!=="crosshair"} data-grid={appearance.gridLines} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={symbol+" "+mode+" price chart; use arrow keys to pan and plus or minus to zoom"} tabIndex={0}
      onKeyDown={e=>{switch(e.key){case"ArrowLeft":shift(-Math.max(1,Math.round(view.slots/8)));break;case"ArrowRight":shift(Math.max(1,Math.round(view.slots/8)));break;case"+":case"=":zoom(1);break;case"-":zoom(-1);break;case"Home":reset();break;case"Escape":selectTool("crosshair");break;default:return;}e.preventDefault();}}
      onPointerDown={e=>{if(e.button!==0)return;const {px,py}=position(e);if(px<left||px>=right||py<top||py>finalBottom)return;e.currentTarget.setPointerCapture(e.pointerId);
       if(tool==="crosshair"){if(e.pointerType==="touch"){if(fullWorkspace)e.preventDefault();touchPoints.current.set(e.pointerId,{x:e.clientX,y:e.clientY});if(touchPoints.current.size>1){lastTap.current=null;pinchDistance.current=pinchGap();drag.current=null;setCursor(null);return;}}drag.current={x:e.clientX,moved:false,y:e.clientY,bounds:fullWorkspace&&e.pointerType!=="touch"?{minT,maxT,axis,height:Math.max(1,priceBottom-top)}:undefined};return;}if(py>priceBottom)return;const p=drawingPoint(px,py);if(!p)return;if(tool==="text"){setTextDraft({point:p,x:px,y:py});return;}if(tool==="horizontal"||tool==="vertical"){addDrawing({kind:tool,a:p,b:p});return;}drawingStart.current=p;setDraft({kind:tool,a:p,b:p});}}
      onPointerUp={e=>{
       if(e.pointerType==="touch"){
        const stationaryTap=fullWorkspace&&touchPoints.current.size===1&&touchPoints.current.has(e.pointerId)&&drag.current&&!drag.current.moved;
        const previous=lastTap.current;
        lastTap.current=null;
        if(stationaryTap){
         const tap={time:e.timeStamp,x:e.clientX,y:e.clientY};
         if(previous&&tap.time-previous.time<350&&Math.hypot(tap.x-previous.x,tap.y-previous.y)<24)reset();
         else lastTap.current=tap;
        }
       }
       touchPoints.current.delete(e.pointerId);if(touchPoints.current.size<2)pinchDistance.current=null;if(drawingStart.current&&tool!=="crosshair"){const {px,py}=position(e),p=drawingPoint(px,py);if(p)addDrawing({kind:tool,a:drawingStart.current,b:p});drawingStart.current=null;setDraft(null);}drag.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}
      onPointerCancel={()=>{lastTap.current=null;touchPoints.current.clear();pinchDistance.current=null;drag.current=null;drawingStart.current=null;setDraft(null);setCursor(null);}}
      onDoubleClick={e=>{if(tool!=="crosshair")return;e.preventDefault();reset();}}
      onPointerLeave={()=>{if(!drag.current&&!drawingStart.current)setCursor(null);}}
      onPointerMove={e=>{const {px,py}=position(e);if(touchPoints.current.has(e.pointerId)){touchPoints.current.set(e.pointerId,{x:e.clientX,y:e.clientY});if(touchPoints.current.size>1){const distance=pinchGap(),previous=pinchDistance.current;if(previous&&distance>previous*1.14){zoom(1);pinchDistance.current=distance;}else if(previous&&distance<previous*.87){zoom(-1);pinchDistance.current=distance;}return;}}if(drawingStart.current&&tool!=="crosshair"){const p=drawingPoint(px,py);if(p)setDraft({kind:tool,a:drawingStart.current,b:p});return;}
       if(drag.current){const g=drag.current;if(g.bounds&&g.y!==undefined&&(g.moved||Math.abs(e.clientY-g.y)>=4)){const shiftT=(e.clientY-g.y)*(g.bounds.maxT-g.bounds.minT)/g.bounds.height;setManualPrice({minT:g.bounds.minT+shiftT,maxT:g.bounds.maxT+shiftT,axis:g.bounds.axis});g.moved=true;}const dx=e.clientX-drag.current.x,delta=Math.trunc(dx/Math.max(2,step));if(delta!==0){drag.current.x+=delta*Math.max(2,step);drag.current.moved=true;shift(-delta);return;}if(drag.current.moved)return;}
       if(px<left||px>=right||py<top||py>finalBottom||indexAt(px)<0||indexAt(px)>=visible.length){setCursor(null);return;}setCursor({index:Math.max(0,Math.min(visible.length-1,indexAt(px))),y:py});}}>
      <defs><clipPath id={plotRefId}><rect x={left} y={top} width={right-left} height={priceBottom-top}/></clipPath><linearGradient id={id+"area"} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--chart-line)" stopOpacity=".30"/><stop offset="100%" stopColor="var(--chart-line)" stopOpacity=".02"/></linearGradient></defs>
      {sessionBands(visible,extended).map(b=><rect key={b.start} data-session-band="extended" x={Math.max(left,x(b.start)-step/2)} y={top} width={Math.min(right,x(b.end-1)+step/2)-Math.max(left,x(b.start)-step/2)} height={priceBottom-top} fill="#8793a4" opacity=".10"/>)}
      {tall&&visible.length>0&&sessionBands(visible,extended).map(b=>(b.end-b.start)*step>150&&!(y(visible[extreme(false)].low)>priceBottom-90&&Math.abs(x(extreme(false))-x(b.start)-70)<150)&&<text key={"band"+b.start} x={Math.max(left,x(b.start)-step/2)+14} y={priceBottom-12} className="radar-chart-axis">{marketSessionState(new Date(visible[b.start].timestamp))==="after-hours"?"After hours":"Before the open"}</text>)}
      {roundTicks?roundTicks.map(value=><g key={value}><line className="radar-chart-grid radar-grid-horizontal" x1={left} x2={right} y1={y(value)} y2={y(value)}/>{!(visualLast&&Math.abs(y(value)-y(visualLast.close))<(countdown?38:30))&&<text x={width-6} y={y(value)+5} textAnchor="end" className="radar-chart-axis">{axisLabel(value)}</text>}</g>):Array.from({length:gridCount+1},(_,i)=>{const py=top+(priceBottom-top)*i/gridCount;return <g key={i}><line className="radar-chart-grid radar-grid-horizontal" x1={left} x2={right} y1={py} y2={py}/><text x={right+8} y={py+4} className="radar-chart-axis">{axisLabel(yPrice(py))}</text></g>;})}
      {labels.map(i=><g key={i}><line className="radar-chart-grid radar-grid-vertical" x1={x(i)} x2={x(i)} y1={top} y2={fullWorkspace?priceBottom:finalBottom}/><text x={Math.max(left+36,Math.min(right-36,x(i)))} y={height-10} textAnchor="middle" className="radar-chart-axis">{fullWorkspace?tickLabel(i):timeFormatter.format(new Date(visible[i].timestamp))}</text></g>)}
      {!fullWorkspace&&<path className="radar-chart-boundary" d={`M${right} 0 V${finalBottom+5} H${left}`}/>}
      {volumeVisible&&!fullWorkspace&&<><line className="radar-chart-boundary" x1={left} x2={right} y1={priceBottom+5} y2={priceBottom+5}/><text x={left+4} y={priceBottom+19} className="radar-chart-axis">{volumeLabel}</text></>}
      <g clipPath={`url(#${plotRefId})`}>
      {visual.map((b,i)=><g key={b.timestamp+(fastInterval?":"+i:"")} data-session={extended(b)?"extended":undefined}>
       {(mode==="candles"||mode==="heikin")&&<><line x1={x(i)} x2={x(i)} y1={y(b.high)} y2={y(b.low)} stroke={tone(b)} strokeWidth={fullWorkspace?Math.max(1,Math.min(8,candleWidth/5)):undefined} strokeLinecap={fullWorkspace?"round":undefined}/><rect x={x(i)-candleWidth/2} y={Math.min(y(b.open),y(b.close))} width={candleWidth} height={Math.max(fullWorkspace?2:1,Math.abs(y(b.open)-y(b.close)))} fill={tone(b)} rx={fullWorkspace?Math.min(5,candleWidth/4,Math.abs(y(b.open)-y(b.close))/2):".5"}/></>}
       {mode==="bars"&&<path d={`M${x(i)} ${y(b.high)} V${y(b.low)} M${x(i)-candleWidth/2} ${y(b.open)} H${x(i)} M${x(i)} ${y(b.close)} H${x(i)+candleWidth/2}`} stroke={tone(b)} fill="none"/>}
      </g>)}
      {(mode==="line"||mode==="area")&&sessionLineRuns(visible,extended).map(run=>{
       const points=visible.slice(run.start,run.end).map((b,i)=>x(i+run.start)+","+y(b.close)).join(" "),color=run.extended?"#8793a4":"var(--chart-line)";
       return <g key={run.start} data-session={run.extended?"extended":undefined}>{mode==="area"&&run.end-run.start>1&&<polygon points={x(run.start)+","+priceBottom+" "+points+" "+x(run.end-1)+","+priceBottom} fill={run.extended?"#8793a4":`url(#${id+"area"})`} opacity={run.extended?.14:1}/>}<polyline points={points} fill="none" stroke={color} strokeWidth="2"/>{run.end-run.start===1&&<circle cx={x(run.start)} cy={y(visible[run.start].close)} r="3" fill={color}/>}</g>;
      })}
      {mapEnabled&&vwapOn&&vwap&&<path d={linePath(visible.map(b=>vwap.values.get(Date.parse(endOf(b)))??null),0,visible.length,x,y)} fill="none" stroke="#ffbe0b" strokeWidth={tall?3.5:2} strokeLinejoin="round" strokeLinecap="round" pointerEvents="none"/>}
      {plottedLevels.map(level=><line key={level.label} x1={left} x2={right} y1={y(level.price)} y2={y(level.price)} stroke="#94a3b8" strokeWidth="1" strokeDasharray="4 5" opacity=".65" pointerEvents="none"/>)}
      {overlaySeries.map(s=><path key={s.label} d={linePath(s.values,studyStart,studyEnd,x,y)} fill="none" stroke={s.color} strokeWidth="1.4" strokeDasharray={s.dash}/>)}
      {htf&&<HtfCisdMarks result={htf} at={renderedJoin?i=>i<htfPrefix?-1:(renderedJoin.group[i-htfPrefix]??rendered.length)-view.start:undefined} offset={studyStart+htfPrefix} count={visible.length} x={x} y={y} left={left} right={right} top={top} bottom={priceBottom}/>}
      {htf&&htfPanel&&<HtfCandlePanel result={htf} x0={x(visible.length-1)+step*1.5} step={10} y={y} top={top} bottom={priceBottom} now={now??quoteNow}/>}
      
      {huntMarks.map(h=>{const px=x(h.at),x1=h.fromAt<0?left:x(h.fromAt),py=y(h.level),bar=visible[h.at],up=h.direction==="up",color=up?"#16a36a":"#dc5360",tip=up?y(bar.low)+8:y(bar.high)-8,label=up?"Sweep ↑":"Sweep ↓";return <g key={"hunt"+h.reclaim.timestamp} pointerEvents="none"><title>{up?"Liquidity hunt: price dipped below the earlier low at "+h.level.toFixed(2)+" (to "+h.extreme.toFixed(2)+"), then closed back above it on the same candle.":"Liquidity hunt: price rose above the earlier high at "+h.level.toFixed(2)+" (to "+h.extreme.toFixed(2)+"), then closed back below it on the same candle."} Description only, not a buy or sell signal; sweeps did not beat random times in our tests.</title><line x1={x1} x2={px} y1={py} y2={py} stroke="#38bdf8" strokeWidth="1" strokeDasharray="2 3" opacity=".8"/><path d={up?`M${px} ${tip} l-5 9 h10 z`:`M${px} ${tip} l-5 -9 h10 z`} fill={color}/>{shownLabels.has("hunt"+h.reclaim.timestamp)&&<text x={px} y={Math.max(top+10,Math.min(priceBottom-4,up?tip+20:tip-12))} fontSize="10" textAnchor="middle" fill={color} stroke="var(--chart-bg)" strokeWidth="3" paintOrder="stroke">{label}</text>}</g>;})}
      {structureLines.map(d=>{const x1=d.fromAt<0?left:x(d.fromAt),x2=d.toAt>=visible.length?right:x(d.toAt),py=y(d.price),color=d.kind==="Sweep"?"#94a3b8":d.direction==="bullish"?"#16a36a":"#dc5360",label=d.kind==="Sweep"?"Sweep":d.kind;return <g key={d.kind+d.from.timestamp+d.to.timestamp} pointerEvents="none"><title>{label}: {d.kind==="Sweep"?"price poked through an earlier "+(d.direction==="bearish"?"high":"low")+" and closed back inside.":"price closed through an earlier swing "+(d.direction==="bullish"?"high":"low")+"."} Description only — on our tests it did not predict the next move.</title><line x1={x1} x2={x2} y1={py} y2={py} stroke={color} strokeWidth="1.2" strokeDasharray={d.kind==="Sweep"?"2 3":d.kind==="CHoCH"?"6 3":undefined}/>{d.toAt<visible.length&&<circle cx={x2} cy={py} r="2.5" fill={color}/>}{x2-x1>26&&shownLabels.has("st"+d.kind+d.from.timestamp+d.to.timestamp)&&<text x={(x1+x2)/2} y={py+(d.direction==="bullish"?-4:11)} fontSize="10" textAnchor="middle" fill={color} stroke="var(--chart-bg)" strokeWidth="3" paintOrder="stroke">{label}</text>}</g>;})}
      {patternMarks.map(({at,event,bar})=>{const px=x(at),up=event.direction==="bullish",color=up?"#16a36a":event.direction==="bearish"?"#dc5360":"#94a3b8",py=up?Math.min(priceBottom-3,y(bar.low)+13):Math.max(top+9,y(bar.high)-5);return <text key={"pt:"+event.timestamp} data-pattern={event.kind} x={px} y={py} fontSize="9" fontWeight="600" textAnchor="middle" fill={color} stroke="var(--chart-bg)" strokeWidth="2.5" paintOrder="stroke"><title>{event.kind}: {event.detail}</title>{patternCode[event.kind]??event.kind}</text>;})}
      {plottedEvents.map((event,i)=>{const px=x(visible.findIndex(bar=>bar.timestamp===event.timestamp)),py=y(event.level),color=event.direction==="bullish"?"#16a36a":event.direction==="bearish"?"#dc5360":"#94a3b8",labelY=Math.max(top+14,Math.min(priceBottom-8,py-10-i*16)),labelX=Math.max(left+4,Math.min(right-4,px)),anchor=px>right-140?"end":"start";return <g key={event.kind+":"+event.index+":"+i}><title>{event.kind} context: {event.detail} {chartGlossaryExplanation(event.kind)}</title>{structureKinds.includes(event.kind)&&<line x1={px} x2={right} y1={py} y2={py} stroke={color} strokeDasharray="5 4" opacity=".8"/>}<circle cx={px} cy={py} r="3" fill={color}/><line x1={px} y1={py} x2={labelX} y2={labelY} stroke={color}/><text x={labelX} y={labelY} fontSize="11" textAnchor={anchor} fill={color} stroke="var(--chart-bg)" strokeWidth="3" paintOrder="stroke">{event.kind} · context</text></g>;})}
      {showDrawings&&!replay&&drawings.map(drawingNode)}{draft&&drawingNode(draft,"draft")}
      </g>
      {steps&&<g data-pane="momentum"><rect x="0" y="0" width={width} height={stepsHeight} rx={tall?28:14} fill="var(--chart-pane)"/>
       {stepValues.map((v,i)=>{const kind=momentumKind(histogram,studyStart+i);if(v===null||kind===null)return null;const w=Math.max(1,step-Math.min(2,step*.2)),sx=x(i)-w/2,edge=stepFloor-v*stepUnit,outer=Math.abs(edge-stepFloor)<3?stepFloor+(v<0?3:-3):edge,color=momentumKinds[kind][2],tread=tall?7:4;return <g key={visible[i].timestamp+":"+i} data-momentum={kind}><path d={stepPath(sx,w,outer,stepFloor)} fill={color} fillOpacity=".5"/><rect x={sx} y={v>=0?Math.min(outer,stepFloor-tread):Math.max(outer-tread,stepFloor)} width={w} height={tread} rx={Math.min(tread,w)/2} fill={color}/></g>;})}
       <line x1={left} x2={right} y1={stepFloor} y2={stepFloor} stroke="var(--chart-axis-color)" strokeWidth={tall?2:1}/>{stepValues.every(v=>v===null)&&<text x={width/2} y={stepsHeight/2+10} textAnchor="middle" className="radar-chart-axis">Momentum needs 34 finished candles</text>}</g>}
      {volumePane>0&&<g data-pane="volume"><rect x="0" y={priceBottom+(tall?10:4)} width={width} height={height-priceBottom-(tall?10:4)} rx={tall?28:14} fill="var(--chart-pane)" opacity={rsiOn||macdOn?0:1}/>
       <defs><pattern id={id+"late"} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="9" fill="var(--chart-axis-color)" fillOpacity=".35"/></pattern></defs>
       {lateAt>=0&&<rect x={x(lateAt)-step/2} y={volumeBottom-volumeHeight} width={Math.max(0,x(visible.length-1)+step/2-(x(lateAt)-step/2))} height={volumeHeight} rx="10" fill={`url(#${id+"late"})`}><title>Share counts here are still partial. The full count arrives about 15 minutes later.</title></rect>}
       {visible.map((b,i)=>{const w=Math.max(1,step-Math.min(2,step*.2)),sx=x(i)-w/2,tread=tall?7:3,h=b.volume>0?Math.max(tread,Math.min(1,b.volume/maxVol)*volumeHeight):0;return h?<g key={b.timestamp+":"+i}><path d={stepPath(sx,w,volumeBottom-h,volumeBottom)} fill={tone(b)} fillOpacity=".5"/><rect x={sx} y={volumeBottom-h} width={w} height={tread} rx={Math.min(tread,w)/2} fill={tone(b)}/>{b.volume>maxVol&&(tall||x(i)>340)&&<text x={Math.max(left+24,Math.min(right-24,x(i)))} y={volumeBottom-volumeHeight-6} textAnchor="middle" className="radar-chart-axis" fontWeight="700">{compactCount(b.volume)}</text>}</g>:null;})}</g>}
      {!fullWorkspace&&volumeVisible&&visible.map((b,i)=><rect key={b.timestamp+(fastInterval?":"+i:"")} x={x(i)-candleWidth/2} y={volumeBottom-b.volume/maxVol*volumeHeight} width={candleWidth} height={b.volume/maxVol*volumeHeight} fill={tone(b)} opacity=".40"/>)}
      {rsiOn&&<g><line className="radar-chart-boundary" x1={left} x2={right} y1={rsiTop} y2={rsiTop}/><text x={left+4} y={rsiTop+13} className="radar-chart-axis" tabIndex={0}><title>{chartGlossaryExplanation("RSI")}</title>RSI 14</text>{[30,50,70].map(n=><g key={n}><line className="radar-chart-grid radar-grid-horizontal" x1={left} x2={right} y1={ry(n)} y2={ry(n)} strokeDasharray="3 3"/><text x={right+8} y={ry(n)+4} className="radar-chart-axis">{n}</text></g>)}<path d={linePath(studies.rsi,studyStart,studyEnd,x,ry)} fill="none" stroke="#34c77d" strokeWidth="1.5"/></g>}
      {macdOn&&<g><line className="radar-chart-boundary" x1={left} x2={right} y1={macdTop} y2={macdTop}/><text x={left+4} y={macdTop+13} className="radar-chart-axis" tabIndex={0}><title>{chartGlossaryExplanation("MACD")}</title>MACD 12, 26, 9</text><line x1={left} x2={right} y1={my(0)} y2={my(0)} className="radar-chart-grid radar-grid-horizontal"/><text x={right+8} y={my(0)+4} className="radar-chart-axis">0</text>{studies.macd.histogram.slice(studyStart,studyEnd).map((v,i)=>v===null?null:<rect key={i} x={x(i)-candleWidth/2} y={Math.min(my(v),my(0))} width={candleWidth} height={Math.max(1,Math.abs(my(v)-my(0)))} fill={v>=0?up:down} opacity=".7"/>)}<path d={linePath(studies.macd.line,studyStart,studyEnd,x,my)} stroke="#60a5fa" fill="none"/><path d={linePath(studies.macd.signal,studyStart,studyEnd,x,my)} stroke="#f59e0b" fill="none"/></g>}
      {tall&&visible.length>2&&mode==="candles"&&[true,false].map(up=>{const at=extreme(up),value=up?visible[at].high:visible[at].low,label=(up?"High ":"Low ")+axisLabel(value),w=label.length*8.4+26,px=Math.max(left,Math.min(right-w,x(at)-w/2)),edge=Math.max(top+34,Math.min(priceBottom-34,y(value))),py=up?edge-40:edge+10;return <g key={label} pointerEvents="none"><rect x={px} y={py} width={w} height="30" rx="15" fill={momentumKinds[up?0:2][2]}/><text x={px+w/2} y={py+20} textAnchor="middle" fontSize="15" fontWeight="700" fill="#13202b">{label}</text></g>;})}
      {tall&&visualLast&&inPricePane(visualLast.close)&&<g pointerEvents="none"><line x1={Math.min(right,x(visible.length-1)+candleWidth/2+4)} x2={right} y1={y(visualLast.close)} y2={y(visualLast.close)} stroke={tone(visualLast)} strokeWidth="3" strokeDasharray="1 9" strokeLinecap="round"/><rect x={right+4} y={y(visualLast.close)-(countdown?28:20)} width={width-right-4} height={countdown?56:40} rx="18" fill={tone(visualLast)}/><text x={(right+4+width)/2} y={y(visualLast.close)+(countdown?-2:7)} textAnchor="middle" fontSize={Math.min(19,(width-right-20)/axisLabel(visualLast.close).length*1.7)} fontWeight="700" fill={isLightColor(tone(visualLast))?"#10141c":"#fff"}>{axisLabel(visualLast.close)}</text>{countdown&&<text x={(right+4+width)/2} y={y(visualLast.close)+17} textAnchor="middle" fontSize="14" fontWeight="600" fill={isLightColor(tone(visualLast))?"#10141c":"#fff"}>next {countdown}</text>}</g>}
      {!tall&&visualLast&&inPricePane(visualLast.close)&&<><line x1={left} x2={right} y1={y(visualLast.close)} y2={y(visualLast.close)} stroke={tone(visualLast)} strokeDasharray="4 4" opacity=".8"/><rect x={right+2} y={y(visualLast.close)-10} width={width-right-4} height={countdown?34:21} rx="2" fill={tone(visualLast)}/><text x={right+7} y={y(visualLast.close)+4} fontSize="11" fontWeight="650" fill={isLightColor(tone(visualLast))?"#10141c":"#fff"}>{axisLabel(visualLast.close)}</text>{countdown&&<text x={right+7} y={y(visualLast.close)+17} fontSize="10" fill={isLightColor(tone(visualLast))?"#10141c":"#fff"}>{countdown}</text>}</>}
      {sessionReference!==null&&inPricePane(sessionReference)&&<g pointerEvents="none"><title>{(referenceLabel?referenceLabel+" · ":"")+"official consolidated close, separately from observed minute candle"}</title><line x1={left} x2={right} y1={y(sessionReference)} y2={y(sessionReference)} stroke="var(--chart-axis-color)" strokeDasharray="2 4" opacity=".75"/><rect x={right+2} y={Math.max(top,Math.min(priceBottom-20,Math.abs(y(sessionReference)-y(visualLast!.close))<24?y(visualLast!.close)+16:y(sessionReference)-10))} width={width-right-4} height="20" rx="2" fill="var(--surface)"/><text x={right+5} y={Math.max(top,Math.min(priceBottom-20,Math.abs(y(sessionReference)-y(visualLast!.close))<24?y(visualLast!.close)+16:y(sessionReference)-10))+14} className="radar-chart-axis" fontSize="11">Close {axisLabel(sessionReference)}</text></g>}
      {cursor&&active&&<g pointerEvents="none"><line className="radar-chart-crosshair" x1={x(selectedIndex)} x2={x(selectedIndex)} y1={top} y2={finalBottom}/>{cursor.y<=priceBottom&&<><line className="radar-chart-crosshair" x1={left} x2={right} y1={cursor.y} y2={cursor.y}/><rect x={right+2} y={cursor.y-10} width={width-right-4} height="21" rx="3" fill="var(--chart-label-bg)"/><text x={right+7} y={cursor.y+4} fontSize="11" fill="var(--chart-label-text)">{axisLabel(yPrice(cursor.y))}</text></>}<rect x={Math.max(left,Math.min(right-164,x(selectedIndex)-82))} y={height-25} width="164" height="22" rx="3" fill="var(--chart-label-bg)"/><text x={Math.max(left,Math.min(right-164,x(selectedIndex)-82))+82} y={height-11} fontSize="10" textAnchor="middle" fill="var(--chart-label-text)">{fullWorkspace?crossTime.format(new Date(active.timestamp))+(active.through&&!/(?:d|w|mo)$/.test(interval)?" to "+shortClock.format(new Date(active.through)):""):timeFormatter.format(new Date(active.timestamp))}</text></g>}
      {fullWorkspace&&([...(rsiOn?[["rsi",rsiTop] as const]:[]),...(macdOn?[["macd",macdTop] as const]:[])]).map(([key,py])=><rect key={key} x={left} y={py-3} width={right-left} height={6} fill="transparent" className="radar-pane-resize" role="separator" aria-label={"Resize "+key.toUpperCase()+" pane"} aria-orientation="horizontal" tabIndex={0} onPointerDown={e=>{e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);setPaneGesture({key,start:e.clientY,ratio:paneRatios[key]});}} onPointerMove={e=>{const g=paneGesture;if(g&&e.currentTarget.hasPointerCapture(e.pointerId)){e.stopPropagation();resizePane(key,g.ratio+(g.start-e.clientY)/Math.max(1,finalBottom-top));}}} onPointerUp={e=>{e.stopPropagation();setPaneGesture(null);}} onLostPointerCapture={()=>{setPaneGesture(null);}} onKeyDown={e=>{if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();resizePane(key,paneRatios[key]+(e.key==="ArrowUp"?.01:-.01));}}}/>)}
      {fullWorkspace&&<rect className="radar-price-axis-drag" data-price-axis={manual?"manual":"auto"} x={right} y={top} width={width-right} height={Math.max(0,priceBottom-top)} fill="transparent" role="button" tabIndex={0} aria-label="Price axis: drag vertically to scale, double click to restore auto scale" onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);axisGesture.current={start:e.clientY,height:e.currentTarget.getBoundingClientRect().height,bounds:{minT,maxT},axis};setCursor(null);}} onPointerMove={e=>{const g=axisGesture.current;if(!g||!e.currentTarget.hasPointerCapture(e.pointerId))return;e.stopPropagation();if(Math.abs(e.clientY-g.start)<2)return;setManualPrice({...dragPriceAxis(g.bounds,e.clientY-g.start,g.height,g.axis==="log"),axis:g.axis});}} onPointerUp={e=>{e.stopPropagation();axisGesture.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}} onPointerCancel={e=>{e.stopPropagation();axisGesture.current=null;}} onLostPointerCapture={()=>{axisGesture.current=null;}} onWheel={e=>{if(!e.deltaY)return;e.stopPropagation();setManualPrice({...dragPriceAxis({minT,maxT},Math.sign(e.deltaY)*14,100,axis==="log"),axis});}} onDoubleClick={e=>{e.stopPropagation();setManualPrice(null);}} onKeyDown={e=>{if(!["ArrowUp","ArrowDown","Home","Enter"," "].includes(e.key))return;e.stopPropagation();e.preventDefault();if(["Home","Enter"," "].includes(e.key))setManualPrice(null);else setManualPrice({...dragPriceAxis({minT,maxT},e.key==="ArrowDown"?20:-20,100,axis==="log"),axis});}}><title>Drag vertically to scale · double click to restore auto scale</title></rect>}

      {fullWorkspace&&!replay&&tool==="crosshair"&&cursor&&active&&cursor.y<=priceBottom&&yPrice(cursor.y)>0&&<g className="radar-crosshair-alert" role="button" tabIndex={0} aria-label="Create price alert at crosshair" onPointerMove={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();setAlertLevel(yPrice(cursor.y));}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();setAlertLevel(yPrice(cursor.y));}}}><title>Create price alert at crosshair</title><rect x={right-24} y={cursor.y-10} width="22" height="21" rx="4" fill="var(--chart-label-bg)"/><path d={`M${right-18} ${cursor.y}h10m-5 -5v10`} stroke="var(--chart-label-text)" strokeWidth="1.6"/></g>}
           {htf&&(!tall||htfOpen)&&<HtfCisdDashboard result={htf} x={tall||!htfPanel?right-8:left+8+Math.min(300,right-left-16)} y={!tall&&(width<700||htfPanel)?priceBottom-6:top+8} anchor={!tall&&(width<700||htfPanel)?"bottom":"top"} maxWidth={right-left-16} now={now??quoteNow} collapsed={!htfOpen} onToggle={()=>setHtfCollapsed(htfOpen)}/>}
     </svg>}
     {steps&&source.length>0&&<div className="chart-pane-head" data-pane="momentum"><h2>Momentum{activeKind!==null&&<b style={{color:momentumKinds[activeKind][2]}}> {momentumKinds[activeKind][0]}</b>}</h2>{tall&&<ul aria-label="What the step colors mean">{momentumKinds.map(([,label,color])=><li key={label}><i style={{background:color}}/>{label}</li>)}</ul>}</div>}
     {tall&&active&&<div className="chart-tall-readout" style={{top:area.top+stepsHeight-10}}><strong>{spanLabel(active)}</strong>{([["Open",active.open],["High",active.high],["Low",active.low]] as const).map(([label,value])=><span key={label}>{label} <b>{chartPrice(value)}</b></span>)}<span>Close <b style={{color:tone(active)}}>{chartPrice(active.close)}</b></span>{mapEnabled&&vwapOn&&<span title="Average price paid since the open, weighted by shares (VWAP)"><i/>Average paid <b>{vwapValue==null?"after the open":chartPrice(vwapValue)}</b></span>}{htfOn&&<button type="button" aria-expanded={htfOpen} onClick={()=>setHtfCollapsed(htfOpen)}><i aria-hidden="true" data-bias={htf&&htf.bias>0?"up":htf&&htf.bias<0?"down":undefined}/>Sweep CISD{htf?", "+(htf.bias>0?"bullish":htf.bias<0?"bearish":"no side"):""}</button>}</div>}
     {volumePane>0&&active&&source.length>0&&<div className="chart-pane-head" data-pane="volume"><h2>{volumeUnit==="shares"?"Shares traded":volumeUnit+" traded"} <span>{compactCount(active.volume)} in this candle</span></h2>{tall&&lateAt>=0&&<small>Striped: the full count arrives 15 minutes later</small>}</div>}
     {textDraft&&<form className="radar-text-draft" style={{left:Math.max(4,Math.min(textDraft.x,width-262)),top:Math.max(4,textDraft.y-15)}} onSubmit={e=>{e.preventDefault();const text=String(new FormData(e.currentTarget).get("note")??"").trim().slice(0,120);const at=textDraft.point;setTextDraft(null);if(text)addDrawing({kind:"text",a:at,b:at,text});}}><input ref={textInput} name="note" maxLength={120} aria-label="Chart note text" placeholder="Type a note, then press Enter" onKeyDown={e=>{e.stopPropagation();if(e.key==="Escape")setTextDraft(null);}}/><button type="submit">Add</button><button type="button" aria-label="Cancel note" onClick={()=>setTextDraft(null)}>×</button></form>}
     {shownLevels.map(level=><div key={level.label} className="radar-map-level" style={{left:right-5,top:y(level.price)}}><ChartTerm term={level.label}>{level.label}</ChartTerm></div>)}
     {fullWorkspace&&alertLevel!==null&&<ChartAlertEditor symbol={symbol} price={alertLevel} onClose={()=>setAlertLevel(null)}/>}
     {fullWorkspace&&alerts.length>0&&<Link className="radar-chart-alert-status" role="status" href="/notifications">{triggered.length?triggered.length+" triggered":alerts.length+" active"} price alert{(triggered.length||alerts.length)===1?"":"s"} · View</Link>}
     {fullWorkspace&&!replay&&anchor!==null&&<button className="radar-scroll-latest" onClick={()=>{setViewport(latestChartViewport);setCursor(null);}} title="Scroll to latest" aria-label="Scroll to latest">»</button>}
     {fullWorkspace&&!replay&&(paged.loading||paged.error||paged.exhausted&&view.start===0||paged.limit&&view.start===0||!visible.length&&source.length>0)&&<div className="radar-history-status" role="status">{paged.loading?"Loading older candles…":paged.error??(!visible.length&&source.length?"Empty future space · no observations":paged.limit?"Loaded history limit reached":"End of available history")}</div>}
     {fullWorkspace&&<div className="radar-scale-buttons"><button aria-label="Auto scale and latest" title="Auto scale and latest" aria-pressed={axis==="linear"&&!manual} onClick={()=>{setAxis("linear");reset();}}>A</button><button aria-label="Log scale" title="Logarithmic scale" aria-pressed={axis==="log"} onClick={()=>{setManualPrice(null);setAxis(axis==="log"?"linear":"log");}}>L</button></div>}
    </div>
    </div>
    <div className="radar-chart-footer">
     {rangeControls}
     {fullWorkspace&&<details className="radar-command-menu radar-go-to"><summary aria-label="Go to date" title="Go to date"><ChartCommandIcon name="calendar"/></summary><div><label>Date <input type="date" value={goTo} onChange={e=>setGoTo(e.target.value)}/></label><button disabled={!goTo||!source.some(b=>b.timestamp.slice(0,10)===goTo)} onClick={()=>{setViewport({anchor:source.findLast(b=>b.timestamp.slice(0,10)===goTo)?.timestamp??null,future:0});setCursor(null);}}>Go to loaded date</button><small className="muted">Dates within loaded history only.</small></div></details>}

     {!fullWorkspace&&<><div className="radar-chart-toolgroup" aria-label="Chart navigation" role="group"><button aria-label="Pan to older candles" disabled={view.end<=1} onClick={()=>shift(-Math.max(1,Math.round(visible.length/3)))}>←</button><button aria-label="Pan to newer candles" disabled={view.end===source.length} onClick={()=>shift(Math.max(1,Math.round(visible.length/3)))}>→</button><button aria-label="Zoom out" disabled={view.slots>=source.length} onClick={()=>zoom(-1)}>−</button><button aria-label="Zoom in" disabled={view.slots<=8} onClick={()=>zoom(1)}>+</button><button disabled={!source.length} onClick={fit}>Fit all</button><button aria-pressed={anchor===null} disabled={!source.length} onClick={reset}>Latest</button></div>
     <div className="radar-chart-toolgroup radar-chart-axis-controls"><label className="radar-chart-select">Scale <select aria-label="Price scale" value={axis} onChange={e=>{setManualPrice(null);setAxis(e.target.value as Axis);}}><option value="linear">Linear</option><option value="log">Log</option><option value="percent">Percent</option></select></label><label className="radar-chart-select"><select aria-label="Chart time zone" value={zone} onChange={e=>setZone(e.target.value as Zone)}><option value="Africa/Nairobi">EAT</option><option value="UTC">UTC</option><option value="America/New_York">New York</option></select></label></div>
     {!minimal&&<span className="radar-chart-footer-meta muted">{visible.length}/{source.length} observed bars · {preset&&!replay?preset+" loaded range · ":""}{replay?"Historical replay · ":""}Gaps omitted · {tz}</span>}</>}
     {fullWorkspace&&<div className="radar-range-right"><details className="radar-command-menu radar-clock-menu"><summary aria-label="Chart time zone" title="Time zone" suppressHydrationWarning>{now!==undefined?new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(now)+" "+tz:clockLabel}</summary><div>{timezoneSelect}</div></details><button aria-label="Percentage scale" title="Percentage scale" aria-pressed={axis==="percent"} onClick={()=>{setManualPrice(null);setAxis(axis==="percent"?"linear":"percent");}}>%</button><button aria-label="Logarithmic scale" title="Logarithmic scale" aria-pressed={axis==="log"} onClick={()=>{setManualPrice(null);setAxis(axis==="log"?"linear":"log");}}>L</button><button aria-label="Auto scale" title="Auto scale" aria-pressed={axis==="linear"&&!manual} onClick={()=>{setAxis("linear");reset();}}>A</button><details className="radar-command-menu radar-status-popover"><summary title={sourceStatus+" · "+(referenceLabel??"")} aria-label="Data status and coverage"><ChartCommandIcon name="info"/></summary><div role="status"><strong>{sourceStatus}</strong>{referenceQuote!==undefined&&<span>{referenceLabel} · {chartPrice(referenceQuote)} USD</span>}{footerStatus}</div></details></div>}
    </div>
   </div>
   {!embedded&&!priceOnly&&Array.from({length:(arrangements.find(a=>a[0]===arrangement)?.[2]??1)-1},(_,i)=><RadarComparisonPane key={i} index={i} configuration={comparisons[i]??{symbol:"",interval:""}} onChange={value=>setComparisons(old=>Array.from({length:Math.max(old.length,i+1)},(_,n)=>n===i?value:old[n]??{symbol:"",interval:""}))} primary={{symbol,interval:canonicalInterval(interval),bars,historyBars,sourceStatus,volumeUnit}} appearance={appearance}/>)}
   </div>
   {!onTogglePanel&&showSymbols&&!embedded&&<ChartSymbolPanel symbol={symbol} onClose={()=>setShowSymbols(false)} cryptoQuotes={cryptoQuotes} quoteNow={quoteNow}/>}
   {fullWorkspace&&activePanel&&<div className="radar-widget-spacer" aria-hidden="true"/>}
   {fullWorkspace&&onTogglePanel&&<nav className="radar-chart-icon-rail" aria-label="Chart panels">
    {chartPanels.map(([key,label,icon])=><button key={key} data-research-panel={key!=="watchlist"&&key!=="details"||undefined} title={label} aria-label={label} aria-expanded={activePanel===key} aria-controls={activePanel===key?"chart-side-panel":undefined} onClick={()=>onTogglePanel(key)}><ChartCommandIcon name={icon}/></button>)}
   </nav>}
  </div>
  {fullWorkspace?(!referenceWorkspace&&<div className="radar-paper-panel"><button className="radar-paper-tab" aria-expanded={paperOpen} onClick={()=>setPaperOpen(v=>!v)}>Paper trading <span>{paperOpen?"⌄":"⌃"}</span></button>{paperOpen&&<ChartPaperLedger/>}</div>):footerStatus&&<div className="radar-chart-footer-status">{footerStatus}</div>}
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
