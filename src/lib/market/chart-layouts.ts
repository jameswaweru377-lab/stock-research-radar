import {chartRanges,type ChartRange} from "./chart-tools";
import {validInterval} from "./chart-intervals";
import {validCryptoPair,validCryptoInterval} from "./crypto-market";
import {normalizeSymbol} from "../data/symbol";

export const preferencesKey="radar.chart.preferences.v1";
export const layoutsKey="radar.chart.layouts.v1";
export const activeLayoutKey="radar.chart.active-layout.v1";
export const autosaveKey="radar.chart.autosave.v1";
export const arrangements=[["single","Single",1],["columns","Two columns",2],["stacked","Two stacked",2],["three","Three charts",3],["four","Four charts",4]] as const;
export type Arrangement=typeof arrangements[number][0];
export type ChartAppearance={background:string;grid:string;gridOpacity:number;gridLines:"both"|"horizontal"|"vertical"|"none";up:string;down:string;line:string;crosshair:string};
export const defaultAppearance:ChartAppearance={background:"auto",grid:"auto",gridOpacity:22,gridLines:"both",up:"#2fd07f",down:"#ff6b6f",line:"#34c77d",crosshair:"auto"};
export const palettes=[
 ["Radar",defaultAppearance],
 ["Graphite",{...defaultAppearance,background:"#11151c",grid:"#64748b",gridOpacity:14,up:"#36c9a0",down:"#f06b80",line:"#70b7ff",crosshair:"#9daac0"}],
 ["Midnight",{...defaultAppearance,background:"#091321",grid:"#6884a5",gridOpacity:13,up:"#32d9bd",down:"#ff718c",line:"#75aaff",crosshair:"#94a3b8"}],
 ["Paper",{...defaultAppearance,background:"#f7f9fc",grid:"#8291a7",gridOpacity:18,up:"#09815c",down:"#d43f55",line:"#386bd3",crosshair:"#596579"}],
] as const satisfies readonly (readonly [string,ChartAppearance])[];
export const chartModes=["candles","bars","line","area","heikin"] as const;
export const chartIndicators=["sma20","ema20","ema50","bollinger","rsi","macd","smc","hunt","patterns","htfcisd"] as const;
export type Comparison={symbol:string;interval:string};
export type ChartSettings={mode:typeof chartModes[number];indicators:typeof chartIndicators[number][];volume:boolean;axis:"linear"|"log"|"percent";zone:"Africa/Nairobi"|"UTC"|"America/New_York";appearance:ChartAppearance;arrangement:Arrangement;comparisons:Comparison[];showSymbols:boolean;vwap:boolean;keyLevels:boolean;/** Momentum steps above the candles. */momentum:boolean;/** Join quiet candles until their body can be seen. */joinFlat:boolean};
export const defaultChartSettings:ChartSettings={mode:"candles",indicators:[],volume:true,axis:"linear",zone:"Africa/Nairobi",appearance:defaultAppearance,arrangement:"single",comparisons:[],showSymbols:true,vwap:true,keyLevels:true,momentum:true,joinFlat:true};
export type ChartView={symbol:string;interval:string;preset:ChartRange|null;range?:"recent"|"1d";count?:number};
export type SavedChartLayout={id:string;name:string;view:ChartView;settings:ChartSettings;updatedAt:string};
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const color=(v:unknown,fallback:string,auto=false)=>typeof v==="string"&&(/^#[0-9a-f]{6}$/i.test(v)||(auto&&v==="auto"))?v:fallback;
const choice=<T extends string>(v:unknown,values:readonly T[],fallback:T):T=>values.includes(v as T)?v as T:fallback;
/** Saved layouts that still hold the old standard color move to the new one; a color the person picked stays. */
const restyled=(v:unknown,old:string,now:string)=>v===old?now:color(v,now);
export function parseAppearance(value:unknown):ChartAppearance{
 const a=object(value);
 return {background:color(a.background,"auto",true),grid:color(a.grid,"auto",true),gridOpacity:typeof a.gridOpacity==="number"&&Number.isFinite(a.gridOpacity)?Math.min(100,Math.max(0,a.gridOpacity)):22,gridLines:choice(a.gridLines,["both","horizontal","vertical","none"],"both"),up:restyled(a.up,"#1ba879",defaultAppearance.up),down:restyled(a.down,"#e45c69",defaultAppearance.down),line:color(a.line,defaultAppearance.line),crosshair:color(a.crosshair,"auto",true)};
}
export const canonicalInterval=(v:string)=>v==="1 tick"?"1T":v;
export function validChartSymbol(value:string){return validCryptoPair(value)||normalizeSymbol(value)===value;}
export function validChartInterval(symbol:string,interval:string){return validCryptoPair(symbol)?validCryptoInterval(interval):validInterval(interval);}
export function parseComparison(value:unknown):Comparison{
 const c=object(value);
 const symbol=typeof c.symbol==="string"&&validChartSymbol(c.symbol)?c.symbol:"";
 const interval=typeof c.interval==="string"&&(validInterval(c.interval)||validCryptoInterval(c.interval))&&(!symbol||validChartInterval(symbol,c.interval))?c.interval:"";
 return {symbol,interval};
}
export function parseChartSettings(value:unknown):ChartSettings{
 const s=object(value);
 return {mode:choice(s.mode,chartModes,"candles"),indicators:Array.isArray(s.indicators)?chartIndicators.filter(i=>(s.indicators as unknown[]).includes(i)):[],volume:typeof s.volume==="boolean"?s.volume:true,axis:choice(s.axis,["linear","log","percent"],"linear"),zone:choice(s.zone,["Africa/Nairobi","UTC","America/New_York"],"Africa/Nairobi"),appearance:parseAppearance(s.appearance),arrangement:choice(s.arrangement,arrangements.map(a=>a[0]),"single"),comparisons:Array.isArray(s.comparisons)?s.comparisons.slice(0,3).map(parseComparison):[],showSymbols:typeof s.showSymbols==="boolean"?s.showSymbols:true,vwap:true,keyLevels:true,momentum:s.momentum!==false,joinFlat:s.joinFlat!==false};
}
export function parseChartView(value:unknown):ChartView|null{
 const v=object(value);
 if(typeof v.symbol!=="string"||!validChartSymbol(v.symbol)||typeof v.interval!=="string"||!validChartInterval(v.symbol,v.interval))return null;
 const preset=chartRanges.includes(v.preset as ChartRange)?v.preset as ChartRange:null;
 return {symbol:v.symbol,interval:v.interval,preset,range:v.range==="1d"?"1d":"recent",count:[1,10,100,1000].includes(v.count as number)?v.count as number:undefined};
}
export function parseLayouts(value:unknown):SavedChartLayout[]{
 if(!Array.isArray(value))return [];
 const seen=new Set<string>();
 return value.flatMap(item=>{const l=object(item),view=parseChartView(l.view);if(!view||typeof l.id!=="string"||!/^[-a-zA-Z0-9]{1,80}$/.test(l.id)||seen.has(l.id)||typeof l.name!=="string"||!l.name.trim()||typeof l.updatedAt!=="string"||!Number.isFinite(Date.parse(l.updatedAt)))return [];seen.add(l.id);return [{id:l.id,name:l.name.trim().slice(0,60),view,settings:parseChartSettings(l.settings),updatedAt:l.updatedAt}];}).slice(0,20);
}
export function readLayouts():SavedChartLayout[]{try{return parseLayouts(JSON.parse(localStorage.getItem(layoutsKey)??"[]"));}catch{return [];}}
export function requestedLayout(symbol:string):SavedChartLayout|undefined{
 try{const id=new URLSearchParams(location.search).get("layout");return id?readLayouts().find(l=>l.id===id&&l.view.symbol===symbol):undefined;}catch{return undefined;}
}
export function chartLayoutHref(view:ChartView,id:string){
 const path=validCryptoPair(view.symbol)?"/chart/crypto/"+view.symbol.replace("/","-"):"/chart/"+encodeURIComponent(view.symbol);
 return path+"?layout="+encodeURIComponent(id);
}
export function isLightColor(hex:string){if(!/^#[0-9a-f]{6}$/i.test(hex))return false;const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.179;}
