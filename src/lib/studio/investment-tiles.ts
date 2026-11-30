const finite=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value);
/** Keep three equal-height tiles per row. Positive moves get more width; negative moves stay smaller. */
export function sizeInvestmentTiles<T extends {change:number|null}>(tiles:readonly T[]){
 const change=(tile:T)=>finite(tile.change)?tile.change:Number.NEGATIVE_INFINITY;
 return [...tiles].sort((a,b)=>change(b)-change(a)).map(tile=>{
  const value=change(tile);
  const weight=!Number.isFinite(value)?0.8:value>0?1+Math.min(value,30)/15:value===0?1:0.65+Math.min(Math.abs(value),30)/150;
  return {tile,weight};
 });
}
