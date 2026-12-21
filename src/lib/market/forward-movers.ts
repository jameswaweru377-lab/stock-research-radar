import {geminiDip,grokTrend} from "./ai-strategies";
import {staleSymbols,COST_BPS,START_CAPITAL,WARMUP_BARS,appendBars,pendingOrders,side,toBars,withLive,type FBar,type PendingOrder,type Side} from "./forward-test";
import {signalCells,type SignalCell} from "./forward-signals";

/** Each day's two biggest movers get $1,000 per strategy. They are picked after they moved, so they stay out of every other total. */
export const MOVER_CAPITAL=1_000,MOVERS_PER_DAY=2;
export type MoverPick={symbol:string;pickedOn:string;changePct:number;skipped?:string};
export type MoversState={version:1;picks:MoverPick[];bars:Record<string,FBar[]>;paused:Record<string,string>;basis?:Record<string,number>};
export const emptyMovers=():MoversState=>({version:1,picks:[],bars:{},paused:{}});
export type MoverRow={symbol:string;pickedOn:string;changePct:number;status:"waiting"|"running"|"skipped";note:string;days:number;paused?:string;grok:Side|null;gemini:Side|null;orders:PendingOrder[];signals:Record<string,SignalCell>|null};
const asState=(m:MoversState,startDate:string)=>({version:1 as const,startDate,launchedAt:"",bars:m.bars,paused:m.paused,basis:m.basis??={}});
const scale=(x:Side|null):Side|null=>x&&{...x,value:x.value*MOVER_CAPITAL/START_CAPITAL};

/** The top movers by size of move, not already tracked, with at least 5 dollars of price. */
export function chooseMovers(rows:{symbol:string;price:number;percentChange:number}[],state:MoversState,skip:string[]):{symbol:string;changePct:number}[]{
 const seen=new Set([...state.picks.map(p=>p.symbol),...skip]);
 return [...rows].filter(r=>/^[A-Z]{1,5}$/.test(r.symbol)&&r.price>=5&&Number.isFinite(r.percentChange)&&!seen.has(r.symbol))
  .sort((a,b)=>Math.abs(b.percentChange)-Math.abs(a.percentChange)).filter((r,i,all)=>all.findIndex(x=>x.symbol===r.symbol)===i).slice(0,MOVERS_PER_DAY).map(r=>({symbol:r.symbol,changePct:r.percentChange}));
}
/** A pick starts trading once its day is complete and 200 clean warm-up days ending on that day exist. Days after that are added like the main test. */
export function activate(state:MoversState,raw:Record<string,FBar[]>,today:string){
 for(const p of state.picks){
  if(state.bars[p.symbol]||p.skipped||p.pickedOn>=today)continue;
  const upto=(raw[p.symbol]??[]).filter(b=>b[0]<=p.pickedOn).slice(-WARMUP_BARS);
  const clean=upto.length===WARMUP_BARS&&upto.at(-1)![0]===p.pickedOn&&upto.every(b=>[b[1],b[2],b[3],b[4]].every(n=>Number.isFinite(n)&&n>0)&&b[2]>=Math.max(b[1],b[3],b[4])&&b[3]<=Math.min(b[1],b[2],b[4]));
  if(clean)state.bars[p.symbol]=upto;else p.skipped="Not enough clean price history to start.";
 }
 return appendBars(asState(state,""),raw,today,Object.keys(state.bars));
}
export function moversReport(m:MoversState,live:Record<string,FBar>={}){
 const rows:MoverRow[]=m.picks.map(p=>{
  const base={symbol:p.symbol,pickedOn:p.pickedOn,changePct:p.changePct,days:0,grok:null,gemini:null,orders:[] as PendingOrder[],signals:null};
  if(p.skipped)return {...base,status:"skipped" as const,note:p.skipped};
  const bars=m.bars[p.symbol];
  if(!bars)return {...base,status:"waiting" as const,note:"Picked on "+p.pickedOn+". Starts at the first open after that day closes."};
  const paused=m.paused[p.symbol],stale=staleSymbols(m).has(p.symbol)?"No price since "+bars.at(-1)![0]+". No new orders.":undefined,st=withLive(asState(m,p.pickedOn),live),lb=toBars(st.bars[p.symbol]),days=Math.max(0,lb.length-WARMUP_BARS);
  const orders=pendingOrders(asState(m,p.pickedOn),[p.symbol]).items;
  const g=days>0?scale(side(grokTrend(lb,COST_BPS,p.symbol,1),3)):null,e=days>0?scale(side(geminiDip(lb,COST_BPS,p.symbol,1),1)):null;
  return {...base,status:"running" as const,note:paused??stale??"",days,paused,grok:g,gemini:e,orders,signals:signalCells(bars,p.pickedOn,Boolean(paused||stale),live[p.symbol])};
 });
 return {capital:MOVER_CAPITAL,rows:rows.reverse()};
}
export type MoversReport=ReturnType<typeof moversReport>;
