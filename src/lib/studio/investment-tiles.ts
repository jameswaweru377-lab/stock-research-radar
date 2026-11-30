export type TreemapTile<T> = { tile:T; x:number; y:number; width:number; height:number; areaPercent:number; weight:number; size:"tiny"|"small"|"medium"|"large" };
type Rect={x:number;y:number;width:number;height:number};
function worst(row:number[],side:number):number{
 if(!row.length||side<=0)return Number.POSITIVE_INFINITY;
 const sum=row.reduce((a,b)=>a+b,0),max=Math.max(...row),min=Math.min(...row);
 return Math.max((side*side*max)/(sum*sum),(sum*sum)/(side*side*min));
}
function placeRow(row:number[],rect:Rect):{rects:Rect[];remaining:Rect}{
 const sum=row.reduce((a,b)=>a+b,0),rects:Rect[]=[];
 if(rect.width>=rect.height){
  const stripWidth=rect.height?sum/rect.height:0;
  let y=rect.y;
  for(const area of row){const h=stripWidth>0?area/stripWidth:0;rects.push({x:rect.x,y,width:stripWidth,height:h});y+=h;}
  return {rects,remaining:{x:rect.x+stripWidth,y:rect.y,width:Math.max(0,rect.width-stripWidth),height:rect.height}};
 }
 const stripHeight=rect.width?sum/rect.width:0;
 let x=rect.x;
 for(const area of row){const w=stripHeight>0?area/stripHeight:0;rects.push({x,y:rect.y,width:w,height:stripHeight});x+=w;}
 return {rects,remaining:{x:rect.x,y:rect.y+stripHeight,width:rect.width,height:Math.max(0,rect.height-stripHeight)}};
}
/** Squarified treemap. A damped signed-return weight gives stronger gainers more area while keeping losing and neutral holdings clearly visible. */
export function sizeInvestmentTiles<T extends {change:number|null}>(tiles:readonly T[]):TreemapTile<T>[]{
 if(!tiles.length)return [];
 const weighted=tiles.map((tile,index)=>{
  const value=typeof tile.change==="number"&&Number.isFinite(tile.change)?tile.change:null;
  const magnitude=value===null?0:Math.log1p(Math.min(Math.abs(value),100));
  const weight=value===null?0.85:value>0?1+0.35*magnitude:value===0?1:Math.max(0.55,1-0.12*magnitude);
  return {tile,index,weight};
 }).sort((a,b)=>b.weight-a.weight||a.index-b.index);
 const total=weighted.reduce((sum,item)=>sum+item.weight,0);
 const areas=weighted.map(item=>item.weight/total*10000);
 let remaining:Rect={x:0,y:0,width:100,height:100};
 let cursor=0;
 const positioned=new Map<number,Rect>();
 while(cursor<weighted.length&&remaining.width>0&&remaining.height>0){
  const side=Math.min(remaining.width,remaining.height);
  const row:number[]=[];let rowArea=0;
  while(cursor<areas.length){
   const candidate=areas[cursor];
   if(row.length&&worst([...row,candidate],side)>worst(row,side))break;
   row.push(candidate);rowArea+=candidate;cursor++;
  }
  if(!row.length){row.push(areas[cursor]);rowArea=areas[cursor];cursor++;}
  const placed=placeRow(row,remaining);
  for(let i=0;i<placed.rects.length;i++)positioned.set(cursor-row.length+i,placed.rects[i]);
  remaining=placed.remaining;
 }
 return weighted.map((item,index)=>{
  const rect=positioned.get(index)??{x:0,y:0,width:0,height:0};
  const areaPercent=rect.width*rect.height/100;
  const size=areaPercent<2.5?"tiny":areaPercent<5?"small":areaPercent<12?"medium":"large";
  return {tile:item.tile,x:rect.x,y:rect.y,width:rect.width,height:rect.height,areaPercent,weight:item.weight,size};
 });
}
