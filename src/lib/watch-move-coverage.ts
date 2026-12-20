import {lastCompletedSipSession,marketSessionDate,marketSessionState} from "./studio/market-session";

type MoveQuote={
 changePercent:number|null;
 asOf:string;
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
 if(quote?.changePercent==null||!Number.isFinite(quote.changePercent)||!window.date||marketSessionDate(new Date(quote.asOf))!==window.date)return undefined;
 const applies=window.regular
  ? quote.session==="regular"&&quote.status==="current"&&quote.changeBasis!=="completed-regular"
  : quote.changeBasis==="completed-regular";
 return applies?quote:undefined;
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
