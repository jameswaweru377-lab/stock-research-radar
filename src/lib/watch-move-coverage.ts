import {lastCompletedSipSession,marketSessionDate,marketSessionState,previousMarketSessionDate} from "./studio/market-session";

import type {DisplayQuote} from "./market/display-quote";

export type MoveQuote={
 changePercent:number|null;
 asOf?:string;
 completedDate?:string;
 status?:"current"|"stale";
 session?:string;
 changeBasis?:"completed-regular";
 previousCloseAsOf?:string|null;
 feed?:string|null;
};
type WithChange={quote?:MoveQuote};

export function watchMoveWindow(now:Date){
 const regular=marketSessionState(now)==="regular";
 return {regular,date:regular?marketSessionDate(now):lastCompletedSipSession(now)};
}

export function watchMoveForSession<T extends MoveQuote>(quote:T|undefined,window:ReturnType<typeof watchMoveWindow>):T|undefined{
 if(quote?.changePercent==null||!Number.isFinite(quote.changePercent)||!window.date||(quote.completedDate??(quote.asOf?marketSessionDate(new Date(quote.asOf)):null))!==window.date)return undefined;
 // A single-exchange feed can carry a "previous close" from several sessions back when the stock had no
 // trades there in between, so a live move counts only against the session right before today.
 const applies=window.regular
  ? quote.session==="regular"&&quote.status==="current"&&quote.changeBasis!=="completed-regular"&&
   !!quote.previousCloseAsOf&&marketSessionDate(new Date(quote.previousCloseAsOf))===previousMarketSessionDate(new Date(window.date+"T17:00:00Z"))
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

/** The Today page's "Lost most" and "Gained most": the same moves the Watchlist page counts, biggest first. */
export function watchLeaders(symbols:readonly string[],quotes:Record<string,MoveQuote>,completed:Record<string,DisplayQuote>,now:Date,limit=6){
 const window=watchMoveWindow(now),moves:Record<string,MoveQuote>={};
 for(const symbol of symbols){const move=watchMoveWithClose(symbol,quotes[symbol],completed[symbol],window);if(move)moves[symbol]=move;}
 const change=(symbol:string)=>moves[symbol].changePercent!,moved=Object.keys(moves);
 return {moves,
  lost:moved.filter(symbol=>change(symbol)<0).sort((a,b)=>change(a)-change(b)).slice(0,limit),
  gained:moved.filter(symbol=>change(symbol)>0).sort((a,b)=>change(b)-change(a)).slice(0,limit)};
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
