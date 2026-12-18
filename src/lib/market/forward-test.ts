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
/** Added on 18 Dec after a big one-day jump, so they are kept out of every total (picking winners afterwards flatters the result). */
export const EXTRA_GROUP:{name:string;kind:BusinessKind;symbols:string[]}={name:"Added after a big jump (not in the totals)",kind:"tech",symbols:["ISSC","RXT"]};
export const EXTRA_SYMBOLS=EXTRA_GROUP.symbols;
/** The 25 starting stocks plus any extra that has been added to the saved state. */
export const tracked=(state:ForwardState)=>[...FORWARD_SYMBOLS,...EXTRA_SYMBOLS.filter(s=>state.bars[s])];
export const START_CAPITAL=10_000,COST_BPS=15,WARMUP_BARS=200;
export type FBar=[string,number,number,number,number];
/** bars hold the 200 warm-up days up to and including startDate, then every later day, oldest first. */
export type ForwardState={version:1;startDate:string;launchedAt:string;bars:Record<string,FBar[]>;paused:Record<string,string>};

const valid=(b:FBar)=>[b[1],b[2],b[3],b[4]].every(n=>Number.isFinite(n)&&n>0)&&b[2]>=Math.max(b[1],b[3],b[4])&&b[3]<=Math.min(b[1],b[2],b[4]);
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
/** Adds each stock's completed days after its last stored day (never today's). A big overnight gap or a bad bar pauses that stock for review. */
// shortcut: a gap over 50% is treated as a possible split, not trusted; upgrade to a real split feed if one stock pauses.
export function appendBars(state:ForwardState,raw:Record<string,FBar[]>,today:string){
 const added:Record<string,FBar[]>={};
 for(const s of tracked(state)){
  if(state.paused[s])continue;
  const mine=state.bars[s];
  for(const b of (raw[s]??[]).filter(x=>x[0]>mine.at(-1)![0]&&x[0]<today).sort((a,c)=>a[0].localeCompare(c[0]))){
   const gap=b[1]/mine.at(-1)![4];
   if(!valid(b)||gap>1.5||gap<1/1.5){state.paused[s]="Paused on "+b[0]+": unusual price jump or bad data, needs a check.";break;}
   mine.push(b);(added[s]??=[]).push(b);
  }
 }
 return added;
}

type Side={value:number;returnPct:number;invested:number;trades:number;maxDrawdownPct:number;log:TradeLog[]};
export type ForwardRow={symbol:string;paused?:string;days:number;hold:Side|null;grok:Side|null;gemini:Side|null};
const toBars=(rows:FBar[])=>rows.map(r=>({timestamp:r[0],open:r[1],high:r[2],low:r[3],close:r[4],volume:0}));
const side=(r:StrategyResult,slices:number):Side=>{
 const value=r.equity.at(-1)!.equity,buys=r.log.filter(l=>l.side==="buy").length-r.log.filter(l=>l.side==="sell").length;
 return {value,returnPct:(value/START_CAPITAL-1)*100,invested:Math.max(0,Math.min(1,buys/slices)),trades:r.trades,maxDrawdownPct:r.metrics.maxDrawdown*100,log:r.log};
};
export function buildReport(state:ForwardState){
 const equity:Record<"hold"|"grok"|"gemini",Map<string,number>>={hold:new Map(),grok:new Map(),gemini:new Map()};
 const curves:Record<string,Record<"hold"|"grok"|"gemini",StrategyResult["equity"]>>={};
 const rows=new Map<string,ForwardRow>();
 for(const s of tracked(state)){
  const days=state.bars[s].length-WARMUP_BARS,paused=state.paused[s];
  if(days<1){rows.set(s,{symbol:s,paused,days:0,hold:null,grok:null,gemini:null});continue;}
  const b=toBars(state.bars[s]),h=buyAndHold("asset-hold",s+" hold",b,COST_BPS,1),g=grokTrend(b,COST_BPS,s,1),m=geminiDip(b,COST_BPS,s,1);
  curves[s]={hold:h.equity,grok:g.equity,gemini:m.equity};
  rows.set(s,{symbol:s,paused,days,hold:side(h,1),grok:side(g,3),gemini:side(m,1)});
 }
 const dates=[...new Set(FORWARD_SYMBOLS.flatMap(s=>curves[s]?.hold.map(p=>p.date)??[]))].sort();
 const curve={dates,hold:[] as number[],grok:[] as number[],gemini:[] as number[]};
 for(const k of ["hold","grok","gemini"] as const){
  const last:Record<string,number>={};
  for(const d of dates){
   let total=0;
   for(const s of FORWARD_SYMBOLS){const p=curves[s]?.[k].find(x=>x.date===d);if(p)last[s]=p.equity;total+=last[s]??START_CAPITAL;}
   curve[k].push(total);
  }
 }
 const started=[...rows.values()].filter(r=>r.hold&&FORWARD_SYMBOLS.includes(r.symbol));
 const totals=Object.fromEntries((["hold","grok","gemini"] as const).map(k=>{
  const value=FORWARD_SYMBOLS.reduce((t,s)=>t+(rows.get(s)![k]?.value??START_CAPITAL),0),start=FORWARD_SYMBOLS.length*START_CAPITAL;
  return [k,{value,start,returnPct:(value/start-1)*100,profitable:started.filter(r=>r[k]!.value>START_CAPITAL).length,beatHold:k==="hold"?null:started.filter(r=>r[k]!.value>r.hold!.value).length,trades:started.reduce((t,r)=>t+r[k]!.trades,0)}];
 })) as Record<"hold"|"grok"|"gemini",{value:number;start:number;returnPct:number;profitable:number;beatHold:number|null;trades:number}>;
 return {startDate:state.startDate,launchedAt:state.launchedAt,lastDate:dates.at(-1)??state.startDate,days:Math.max(0,...started.map(r=>r.days)),capitalPerStock:START_CAPITAL,costBps:COST_BPS,stocks:FORWARD_SYMBOLS.length,tested:started.length,
  groups:[...FORWARD_GROUPS,...(EXTRA_SYMBOLS.some(s=>rows.has(s))?[EXTRA_GROUP]:[])].map(g=>({name:g.name,kind:g.kind,rows:g.symbols.filter(s=>rows.has(s)).map(s=>rows.get(s)!)})),totals,curve};
}
export type ForwardReport=ReturnType<typeof buildReport>;

const nextDay=(d:string)=>{const t=new Date(d+"T00:00:00Z");do t.setUTCDate(t.getUTCDate()+1);while(t.getUTCDay()%6===0);return t.toISOString().slice(0,10);};
export type PendingOrder={symbol:string;rule:"grok"|"gemini";side:"buy"|"sell";slices:number};
/** What each rule will do at the next open, found by adding one flat pretend day and reading the trades it makes. Weekends only; a market holiday just shows the same orders a day later. */
export function pendingOrders(state:ForwardState):{date:string;items:PendingOrder[]}{
 const items:PendingOrder[]=[];let date=nextDay(state.startDate);
 for(const s of tracked(state)){
  if(state.paused[s])continue;
  const bars=state.bars[s],last=bars.at(-1)!;date=nextDay(last[0]);
  const b=toBars([...bars,[date,last[4],last[4],last[4],last[4]]]);
  for(const [rule,r] of [["grok",grokTrend(b,COST_BPS,s,1)],["gemini",geminiDip(b,COST_BPS,s,1)]] as const)
   for(const side of ["buy","sell"] as const){const n=r.log.filter(l=>l.date===date&&l.side===side).length;if(n)items.push({symbol:s,rule,side,slices:n});}
 }
 return {date,items};
}
/** The state with today's unfinished day added for each stock, so the same rules show today's fills and value. Never saved. */
export function withLive(state:ForwardState,live:Record<string,FBar>):ForwardState{
 return {...state,bars:Object.fromEntries(Object.entries(state.bars).map(([s,b])=>[s,live[s]&&!state.paused[s]&&live[s][0]>b.at(-1)![0]&&valid(live[s])?[...b,live[s]]:b]))};
}
