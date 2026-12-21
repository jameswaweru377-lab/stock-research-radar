"use client";
import {useMemo} from "react";
import type {FormingMinute} from "../lib/market/forming-minute";
import type {ChartBar} from "../lib/market/chart-intervals";
import type {ChartSettings} from "../lib/market/chart-layouts";
import {canonicalInterval} from "../lib/market/chart-layouts";
import {extendedBar} from "../lib/market/stock-chart-session";
import {mapInterval,mapDate,mergeMapBars,sessionVwap} from "../lib/market/chart-map";
import {analyzeChart,candlePatternHistory} from "../lib/market/chart-analysis";
import {marketStructure,liquidityHunts} from "../lib/market/market-structure";
import {chartStudyIndices,sma,ema,rsi,bollinger,macd,heikinAshi,type Value} from "../lib/market/chart-tools";
import {computeHtfSweepCisd,htfChoicesFor,validHtfChoice} from "../lib/market/htf-sweep-cisd";
import {intervalSeconds} from "./htf-cisd-overlay";
import {joinFlat} from "../lib/market/join-flat";
import {useChartHistory} from "./use-chart-history";
import {useChartMap} from "./use-chart-map";
import {useClosedBars} from "./use-closed-bars";
import {useEngineHistory} from "./use-engine-history";
import type {Replay} from "./chart-replay";

const noBars:ChartBar[]=[];
type SeriesOptions={
 symbol:string;interval:string;adjusted?:boolean;historyBars:ChartBar[];
 fullWorkspace:boolean;embedded:boolean;replay:Replay|null;stairs:boolean;
 joinOn:boolean;mode:ChartSettings["mode"];stock:boolean;now?:number;
 priceOnly:boolean;selected:ChartSettings["indicators"];htfChosen:number|null;
 forming?:FormingMinute|null;
};

/** Shared data pipeline for chart rendering and studies; provisional bars are kept out of completed studies. */
export function useRadarChartSeries({symbol,interval,adjusted,historyBars,fullWorkspace,embedded,replay,stairs,joinOn,mode,stock,now,priceOnly,selected,htfChosen,forming}:SeriesOptions){
 const paged=useChartHistory(symbol,canonicalInterval(interval),adjusted===false?"raw":"split",historyBars,fullWorkspace&&!embedded&&!replay);
 const rawSource=useMemo(()=>replay?replay.bars.slice(0,replay.position):paged.bars,[replay,paged.bars]);
 // Quiet minutes are joined into readable candles here, so drawing, studies and panning all see the same candles.
 const joining=stairs&&joinOn&&(mode==="candles"||mode==="bars")&&/^\d+(?:s|m|h|d|w|mo)$/.test(interval);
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
 const mapBars=useMemo(()=>mapReading?mergeMapBars(mapReading.bars,studyRaw.filter(b=>mapDate(b.timestamp)===mapReading.date&&(mapThrough===undefined||Date.parse(b.timestamp)+mapStep<=mapThrough))):[],[mapReading,studyRaw,mapThrough,mapStep]);
 const vwap=useMemo(()=>mapReading?sessionVwap(mapReading.bars,mapReading.date):null,[mapReading]);
 const sourceOffset=Math.max(0,studyBars.length-source.length);
 const closes=useMemo(()=>studyRaw.map(b=>b.close),[studyRaw]);
 const rawStudies=useMemo(()=>({sma20:sma(closes,20),ema20:ema(closes,20),ema50:ema(closes,50),bollinger:bollinger(closes),rsi:rsi(closes),macd:macd(closes)}),[closes]);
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
 const studyIndices=useMemo(()=>chartStudyIndices(studyRaw,rendered),[studyRaw,rendered]);
 const studies=useMemo(()=>{
  const project=(values:readonly Value[])=>studyIndices.map(i=>values[i]??null);
  return {
   sma20:project(rawStudies.sma20),ema20:project(rawStudies.ema20),ema50:project(rawStudies.ema50),
   rsi:project(rawStudies.rsi),
   bollinger:{upper:project(rawStudies.bollinger.upper),middle:project(rawStudies.bollinger.middle),lower:project(rawStudies.bollinger.lower)},
   macd:{line:project(rawStudies.macd.line),signal:project(rawStudies.macd.signal),histogram:project(rawStudies.macd.histogram)},
  };
 },[studyIndices,rawStudies]);
 const renderedVisual=liveBar?rendered:display;
 return {paged,source,mapEnabled,mapReading,mapStep,mapThrough,mapBars,vwap,sourceOffset,rawStudies,smc,structure,patternHistory,htfOn,htfSeconds,htfPrefix,htfOptions,htf,hunts,display,renderedJoin,rendered,studyIndices,studies,renderedVisual};
}
