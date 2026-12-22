import {modelTrade,RETURN_POLICY} from "./entry-notional";
import {analyzeChart} from "./chart-analysis";
import {directionForBacktest,type BacktestStrategy} from "./chart-backtest";
import {staleSymbols,COST_BPS,type FBar,type ForwardState} from "./forward-test";

export const SIGNAL_GROUPS=[
 {name:"Steady stocks",symbols:["MSFT","JNJ","WMT"]},
 {name:"Volatile stocks",symbols:["TSLA","NVDA","NFLX"]},
];
export const SIGNAL_STRATEGIES:BacktestStrategy[]=["EMA + RSI trend","Candlestick patterns","SMC structure","Combined confluence"];
/** Same hold time as the 5-day test in Strategy Lab. */
export const SIGNAL_HORIZON=5;
type Dir="long"|"short";
export type SignalCell={
 waiting:Dir|null;
 open:{direction:Dir;entryDate:string;entry:number;last:number;returnPct:number}|null;
 closed:{trades:number;wins:number;returnPct:number};
};
export type SignalBook={returnPolicy:typeof RETURN_POLICY;groups:{name:string;rows:{symbol:string;cells:Record<string,SignalCell>}[]}[];strategies:BacktestStrategy[];horizon:number};

/** Replays the walk-forward rules day by day on the saved prices: signal at the close, buy at the next open, sell 5 days later at the close. `live` is today's unfinished day, used only to fill an entry and mark an open trade. */
export function signalCells(bars:FBar[],startDate:string,paused:boolean,live?:FBar):Record<string,SignalCell>{
 const H=SIGNAL_HORIZON,n=bars.length,f=bars.findIndex(b=>b[0]===startDate);
 const today=live&&live[0]>bars[n-1][0]?live:null,all=today?[...bars,today]:bars;
 const dirs:(Record<string,Dir|null>)[]=[];
 // shortcut: saved bars have no volume, so volume is a constant 1 and the volume rule is off; add volume to the saved bars to upgrade.
 for(let i=f;i<n&&f>=0;i++){
  const window=bars.slice(Math.max(0,i-239),i+1).map(b=>({timestamp:b[0]+"T20:00:00Z",open:b[1],high:b[2],low:b[3],close:b[4],volume:1}));
  const a=analyzeChart(window,false,false);
  dirs[i]=Object.fromEntries(SIGNAL_STRATEGIES.map(s=>[s,directionForBacktest(s,a)]));
 }
 const cells:Record<string,SignalCell>={};
 for(const s of SIGNAL_STRATEGIES){
  const cell:SignalCell={waiting:null,open:null,closed:{trades:0,wins:0,returnPct:0}};
  let i=f;
  while(!paused&&f>=0&&i<=n-1){
   const direction=dirs[i]?.[s];
   if(!direction){i++;continue;}
   const e=all[i+1];
   if(!e){cell.waiting=direction;break;}
   const price=i+H<=n-1?all[i+H][4]:all[all.length-1][4];
   const fill=modelTrade(direction,e[1],price,COST_BPS);
   if(!fill)break;
   const {entry,netReturnPct:returnPct}=fill;
   if(i+H<=n-1){cell.closed.trades++;if(returnPct>0)cell.closed.wins++;cell.closed.returnPct+=returnPct;i+=H;continue;}
   cell.open={direction,entryDate:e[0],entry,last:price,returnPct};break;
  }
  cells[s]=cell;
 }
 return cells;
}
export function signalBook(state:ForwardState,live:Record<string,FBar>={}):SignalBook{
 const groups=SIGNAL_GROUPS.map(g=>({name:g.name,rows:g.symbols.map(symbol=>({symbol,cells:signalCells(state.bars[symbol],state.startDate,Boolean(state.paused[symbol])||staleSymbols(state).has(symbol),live[symbol])}))}));
 return {returnPolicy:RETURN_POLICY,groups,strategies:SIGNAL_STRATEGIES,horizon:SIGNAL_HORIZON};
}
