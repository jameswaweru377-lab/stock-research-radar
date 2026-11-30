const finite=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value);
/** Discrete readable tile areas: larger absolute daily moves get more grid cells. */
export function sizeInvestmentTiles<T extends {change:number|null}>(tiles:readonly T[]){
 const magnitude=(tile:T)=>finite(tile.change)?Math.abs(tile.change):0;
 const max=Math.max(0,...tiles.map(magnitude));
 return [...tiles].sort((a,b)=>magnitude(b)-magnitude(a)).map(tile=>{
  const ratio=max>0?magnitude(tile)/max:0;
  const size=ratio>=.65?"large":ratio>=.25?"medium":"small";
  return {tile,size};
 });
}
