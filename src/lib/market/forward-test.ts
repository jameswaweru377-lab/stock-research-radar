import {researchSessions} from "./research-calendar";
import {firstSessionOpeningAfter} from "../studio/market-session";
/** Forward paper test: the Grok and Gemini rules trade 25 stocks on paper, one day at a time, from a fixed start date. Simulated only. */
import {buyAndHold,geminiDip,grokTrend,type StrategyResult,type TradeLog} from "./ai-strategies";
import type {BusinessKind} from "../business-color";

// Chosen up front for size and variety (funds, then one to five big names per sector), not for past results.
export const FORWARD_GROUPS:{name:string;kind:BusinessKind;symbols:string[]}[]=[
 {name:"Market funds",kind:"rest",symbols:["SPY","QQQ","IWM","TLT","GLD"]},
 {name:"Technology",kind:"tech",symbols:["AAPL","MSFT","NVDA","AVGO","CRM"]},
 {name:"Media",kind:"media",symbols:["GOOGL","NFLX"]},
 {name:"Shopping and everyday",kind:"shop",symbols:["AMZN","TSLA","WMT","KO"]},
 {name:"Finance",kind:"money",symbols:["JPM","V","GS"]},
 {name:"Health",kind:"health",symbols:["LLY","JNJ","UNH"]},
 {name:"Energy",kind:"energy",symbols:["XOM","CVX"]},
 {name:"Industry",kind:"make",symbols:["CAT"]},
];
export const FORWARD_SYMBOLS=FORWARD_GROUPS.flatMap(g=>g.symbols);
export const START_CAPITAL=10_000,COST_BPS=15,WARMUP_BARS=200;
export type FBar=[string,number,number,number,number,number?];
/** bars hold the 200 warm-up days up to and including startDate, then every later day, oldest first. */
export type ForwardState={version:1;openings?:Record<string,string>;received?:Record<string,string>;journal?:boolean;through?:string;legacy?:boolean;startDate:string;launchedAt:string;bars:Record<string,FBar[]>;paused:Record<string,string>;
 /** Saved price ÷ the feed's price for the same day, after the feed restated it (a split). Saved bars are never rewritten. */ basis?:Record<string,number>};
const BASIS_TOLERANCE=0.005;
const scaled=(b:FBar,f:number):FBar=>f===1?b:[b[0],b[1]*f,b[2]*f,b[3]*f,b[4]*f];
/** Stocks whose saved prices stop before the newest saved day: a data gap or a stopped ticker, not told apart here. */
function expectedDays(state:ForwardState){
 const days=Object.values(state.bars).flatMap(rows=>rows.slice(WARMUP_BARS).map(r=>r[0]));
 if(!state.journal)return [...new Set(days)].sort();
 const first=firstSessionOpeningAfter(new Date(state.launchedAt));
 return first?researchSessions(first,state.through??state.startDate):[];
}
export function staleSymbols(state:ForwardState|Pick<ForwardState,"bars"|"paused">):Set<string>{
 if(!("launchedAt" in state)||!state.journal){
  const latest=Object.values(state.bars).map(b=>b.at(-1)![0]).sort().at(-1)!;
  return new Set(Object.keys(state.bars).filter(s=>!state.paused[s]&&state.bars[s].at(-1)![0]<latest));
 }
 const expected=expectedDays(state);
 return new Set(Object.keys(state.bars).filter(s=>{
  const actual=state.bars[s].slice(WARMUP_BARS);
  return !state.paused[s]&&(actual.length!==expected.length||expected.some((day,i)=>{
   if(actual[i]?.[0]!==day)return true;
   if(!state.openings)return false;
   const prior=i===0?state.launchedAt:state.received?.[s+"|"+expected[i-1]];
   const stamp=state.openings[s+"|"+day];
   return !stamp||!prior||!(Date.parse(prior)<Date.parse(stamp));
  }));
 }));
}

export const valid=(b:FBar)=>[b[1],b[2],b[3],b[4]].every(n=>Number.isFinite(n)&&n>0)&&b[2]>=Math.max(b[1],b[3],b[4])&&b[3]<=Math.min(b[1],b[2],b[4]);
export function launchState(raw:Record<string,FBar[]>,now:Date):ForwardState{
 const last=FORWARD_SYMBOLS.map(s=>raw[s]?.at(-1)?.[0]);
 if(last.some(d=>!d))throw new Error("Daily prices are missing for some stocks.");
 const startDate=(last as string[]).sort()[0],bars:Record<string,FBar[]>={};
 for(const s of FORWARD_SYMBOLS){
  const upto=raw[s].filter(b=>b[0]<=startDate).slice(-WARMUP_BARS);
  if(upto.length<WARMUP_BARS||!upto.every(valid)||upto.at(-1)![0]!==startDate)throw new Error("Not enough clean price history for "+s+".");
  bars[s]=upto;
 }
 return {version:1,startDate,launchedAt:now.toISOString(),bars,paused:{}};
}
/** Adds each stock's completed days after its last stored day (never today's). The last stored day must be in the
 * same download: the two prices for it show whether the feed restated its basis. A bad bar, an unexplained
 * restatement or a gap over 50% pauses the stock for review; without the overlap day nothing is added. */
// shortcut: a split the feed has not yet restated, under 50%, still reads as a price move; upgrade to dated split records if one appears.
export function appendBars(state:ForwardState,raw:Record<string,FBar[]>,today:string,symbols:string[]=FORWARD_SYMBOLS){
 const added:Record<string,FBar[]>={};
 for(const s of symbols){
  if(state.paused[s])continue;
  const mine=state.bars[s],last=mine.at(-1)!,anchor=(raw[s]??[]).find(x=>x[0]===last[0]);
  if(!anchor||!valid(anchor))continue;
  const ratio=last[4]/anchor[4],factor=Math.abs(ratio-1)<=BASIS_TOLERANCE?1:ratio;
  if(factor!==1){
   if(Math.abs(last[1]/anchor[1]/ratio-1)>BASIS_TOLERANCE){state.paused[s]="Paused: the saved price for "+last[0]+" no longer matches the feed, needs a check.";continue;}
   (state.basis??={})[s]=factor;
  }else delete state.basis?.[s];
  for(const raw_ of (raw[s]??[]).filter(x=>x[0]>last[0]&&x[0]<today).sort((a,c)=>a[0].localeCompare(c[0]))){
   const b=scaled(raw_,factor),gap=b[1]/mine.at(-1)![4];
   if(!valid(b)||gap>1.5||gap<1/1.5){state.paused[s]="Paused on "+b[0]+": unusual price jump or bad data, needs a check.";break;}
   mine.push(b);(added[s]??=[]).push(b);
  }
 }
 return added;
}

export type Side={value:number;returnPct:number;invested:number;trades:number;maxDrawdownPct:number;log:TradeLog[]};
export type ForwardRow={symbol:string;paused?:string;stale?:string;days:number;hold:Side|null;grok:Side|null;gemini:Side|null};
export const toBars=(rows:FBar[])=>rows.map(r=>({timestamp:r[0],open:r[1],high:r[2],low:r[3],close:r[4],volume:r[5]??0}));
export const side=(r:StrategyResult,slices:number):Side=>{
 const value=r.equity.at(-1)!.equity,buys=r.log.filter(l=>l.side==="buy").length-r.log.filter(l=>l.side==="sell").length;
 return {value,returnPct:(value/START_CAPITAL-1)*100,invested:Math.max(0,Math.min(1,buys/slices)),trades:r.trades,maxDrawdownPct:r.metrics.maxDrawdown*100,log:r.log};
};
export function buildReport(state:ForwardState){
 const curves:Record<string,Record<"hold"|"grok"|"gemini",StrategyResult["equity"]>>={};
 const rows=new Map<string,ForwardRow>(),behind=staleSymbols(state);
 for(const s of FORWARD_SYMBOLS){
  const days=state.bars[s].length-WARMUP_BARS,paused=state.paused[s];
  const stale=behind.has(s)?"Incomplete series ending "+state.bars[s].at(-1)![0]+". Valuation and orders unavailable.":undefined;
  if(days<1||paused||stale){rows.set(s,{symbol:s,paused,stale,days,hold:null,grok:null,gemini:null});continue;}
  const b=toBars(state.bars[s]),h=buyAndHold("asset-hold",s+" hold",b,COST_BPS,1),g=grokTrend(b,COST_BPS,s,1),m=geminiDip(b,COST_BPS,s,1);
  curves[s]={hold:h.equity,grok:g.equity,gemini:m.equity};
  rows.set(s,{symbol:s,paused,stale,days,hold:side(h,1),grok:side(g,3),gemini:side(m,1)});
 }
 const expected=expectedDays(state);
 const observed=new Map(FORWARD_SYMBOLS.map(s=>[s,new Set(state.bars[s].slice(WARMUP_BARS).map(b=>b[0]))]));
 const coverage=expected.map(date=>({date,openings:state.openings?FORWARD_SYMBOLS.filter(s=>state.openings?.[s+"|"+date]).length:null,observed:FORWARD_SYMBOLS.filter(s=>observed.get(s)?.has(date)).length,eligible:FORWARD_SYMBOLS.length}));
 const complete=Object.keys(curves).length===FORWARD_SYMBOLS.length&&coverage.every(d=>d.observed===d.eligible);
 const dates=complete?[state.startDate,...expected]:[];
 const curve={dates,hold:[] as number[],grok:[] as number[],gemini:[] as number[]};
 for(const k of ["hold","grok","gemini"] as const){
  curve[k]=dates.map((_,i)=>FORWARD_SYMBOLS.reduce((sum,s)=>sum+curves[s][k][i].equity,0));
 }
 const started=[...rows.values()].filter(r=>r.hold);
 const totals=Object.fromEntries((["hold","grok","gemini"] as const).map(k=>{
  const value=curve[k].at(-1)??(!expected.length&&!behind.size?START_CAPITAL*FORWARD_SYMBOLS.length:null),start=FORWARD_SYMBOLS.length*START_CAPITAL;
  return [k,{value,start,returnPct:value===null?null:(value/start-1)*100,profitable:started.filter(r=>r[k]!.value>START_CAPITAL).length,beatHold:k==="hold"?null:started.filter(r=>r[k]!.value>r.hold!.value).length,trades:started.reduce((t,r)=>t+r[k]!.trades,0)}];
 })) as Record<"hold"|"grok"|"gemini",{value:number|null;start:number;returnPct:number|null;profitable:number;beatHold:number|null;trades:number}>;
 return {coverage,legacy:!!state.legacy,complete,unavailable:FORWARD_SYMBOLS.length-started.length,startDate:state.startDate,launchedAt:state.launchedAt,lastDate:dates.at(-1)??state.startDate,days:Math.max(0,dates.length-1),capitalPerStock:START_CAPITAL,costBps:COST_BPS,stocks:FORWARD_SYMBOLS.length,tested:started.length,stale:FORWARD_SYMBOLS.filter(s=>behind.has(s)),
  groups:FORWARD_GROUPS.map(g=>({name:g.name,kind:g.kind,rows:g.symbols.map(s=>rows.get(s)!)})),totals,curve};
}
export type ForwardReport=ReturnType<typeof buildReport>;

const nextDay=(d:string)=>researchSessions(d,new Date(Date.parse(d)+10*86400000).toISOString().slice(0,10)).find(x=>x>d)??"";
export type PendingOrder={symbol:string;rule:"grok"|"gemini";side:"buy"|"sell";slices:number};
/** Existing rule intents, evaluated at the last known close. */
export function pendingOrders(state:ForwardState,symbols:string[]=FORWARD_SYMBOLS):{date:string;items:PendingOrder[]}{
 const items:PendingOrder[]=[],behind=staleSymbols(state);let date=nextDay(state.startDate);
 for(const s of symbols){
  if(state.paused[s]||behind.has(s))continue;
  const bars=state.bars[s],last=bars.at(-1)!;date=nextDay(last[0]);
  if(!date||state.journal&&date<(firstSessionOpeningAfter(new Date(state.launchedAt))??"9999"))continue;
  const b=toBars(bars);
  for(const [rule,r] of [["grok",grokTrend(b,COST_BPS,s,0)],["gemini",geminiDip(b,COST_BPS,s,0)]] as const)
   for(const side of ["buy","sell"] as const){const n=r.next?.filter(l=>l===side).length;if(n)items.push({symbol:s,rule,side,slices:n});}
 }
 return {date,items};
}
/** The state with today's unfinished day added for each stock, so the same rules show today's fills and value. Never saved. */
export function withLive(state:ForwardState,live:Record<string,FBar>):ForwardState{
 const behind=staleSymbols(state);
 return {...state,bars:Object.fromEntries(Object.entries(state.bars).map(([s,b])=>[s,live[s]&&!state.paused[s]&&!behind.has(s)&&live[s][0]>b.at(-1)![0]&&valid(live[s])?[...b,scaled(live[s],state.basis?.[s]??1)]:b]))};
}
