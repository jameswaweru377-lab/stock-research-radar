type WithChange={quote?:{changePercent:number|null}};
export function groupWatchMoves<T extends WithChange>(rows:readonly T[]){
 const gained:T[]=[], lost:T[]=[], unchanged:T[]=[], unavailable:T[]=[];
 let gains=0,losses=0;
 for(const row of rows){
  const move=row.quote?.changePercent;
  if(move==null||!Number.isFinite(move)){unavailable.push(row);continue;}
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
