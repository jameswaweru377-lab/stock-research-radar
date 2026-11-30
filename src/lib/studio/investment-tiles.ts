const finite=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value);
/** Keep exactly three equal-height tiles per row. Positive daily movers receive more width; negative movers stay compact. */
export function sizeInvestmentTiles<T extends {change:number|null}>(tiles:readonly T[]){
 const change=(tile:T)=>finite(tile.change)?tile.change:Number.NEGATIVE_INFINITY;
 return [...tiles].sort((a,b)=>change(b)-change(a)).map(tile=>{
  const value=change(tile);
  const weight=!Number.isFinite(value)?1:value>0?1+Math.min(value,30)/15:value===0?0.9:0.7;
  return {tile,weight};
 });
}
