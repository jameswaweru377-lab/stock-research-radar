import {lastCompletedSipSession,marketSessionDate,marketSessionState} from "./studio/market-session";

import type {DisplayQuote} from "./market/display-quote";

export type MoveQuote={
 changePercent:number|null;
 asOf?:string;
 completedDate?:string;
 status?:"current"|"stale";
 session?:string;
 changeBasis?:"completed-regular";
};
type WithChange={quote?:MoveQuote};

export function watchMoveWindow(now:Date){
 const regular=marketSessionState(now)==="regular";
 return {regular,date:regular?marketSessionDate(now):lastCompletedSipSession(now)};
}

export function watchMoveForSession<T extends MoveQuote>(quote:T|undefined,window:ReturnType<typeof watchMoveWindow>):T|undefined{
 if(quote?.changePercent==null||!Number.isFinite(quote.changePercent)||!window.date||(quote.completedDate??(quote.asOf?marketSessionDate(new Date(quote.asOf)):null))!==window.date)return undefined;
 const applies=window.regular
  ? quote.session==="regular"&&quote.status==="current"&&quote.changeBasis!=="completed-regular"
  : quote.changeBasis==="completed-regular";
 return applies?quote:undefined;
}

/** Use the saved split-adjusted regular close only when the main quote doesn't cover this completed session. */
export function watchMoveWithClose(symbol:string,primary:MoveQuote|undefined,snapshot:DisplayQuote|undefined,window:ReturnType<typeof watchMoveWindow>):MoveQuote|undefined{
 const accepted=watchMoveForSession(primary,window);
 if(accepted||window.regular)return accepted;
 if(!snapshot||snapshot.symbol!==symbol||snapshot.source!=="Completed SIP session"||snapshot.date!==window.date||
  !Number.isFinite(snapshot.price)||snapshot.price<=0||snapshot.changePercent===null||!Number.isFinite(snapshot.changePercent)||snapshot.changePercent<=-100)return undefined;
 return {changePercent:snapshot.changePercent,completedDate:snapshot.date,status:"stale",changeBasis:"completed-regular"};
}

export function groupWatchMoves<T extends WithChange>(rows:readonly T[], now:Date){
 const window=watchMoveWindow(now);
 const gained:T[]=[], lost:T[]=[], unchanged:T[]=[], unavailable:T[]=[];
 let gains=0,losses=0;
 for(const row of rows){
  const move=watchMoveForSession(row.quote,window)?.changePercent;
  if(move==null){unavailable.push(row);continue;}
  if(move>0){gained.push(row);gains+=move;}
  else if(move<0){lost.push(row);losses-=move;}
  else unchanged.push(row);
 }
 const gainShare=gains+losses>0?Math.min(.65,Math.max(.35,gains/(gains+losses))):.5;
 return {gained,lost,unchanged,unavailable,gainShare};
}
export function watchCoverageNote(known:number,total:number){
 return "Price changes available for "+known+" of "+total+" saved "+(total===1?"stock.":"stocks.");
}
