export type InvestmentTreemapRect={x:number;y:number;width:number;height:number};
export type InvestmentTreemapItem<T>={tile:T;weight:number;rect:InvestmentTreemapRect;area:number};

const finite=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value);

/** Positive daily movers receive more area. Decliners remain visible but use less area. */
export function investmentHeatWeight(change:number|null):number{
 if(!finite(change)) return 0.45;
 if(change>0) return 1+Math.min(change,30)/10;
 if(change===0) return 0.8;
 return Math.max(0.2,0.65-Math.min(Math.abs(change),15)/35);
}

type Weighted<T>={tile:T;weight:number;area:number};
type Rect={x:number;y:number;width:number;height:number};

function worst(row:Weighted<unknown>[],side:number):number{
 if(!row.length||side<=0)return Number.POSITIVE_INFINITY;
 const areas=row.map(item=>item.area),sum=areas.reduce((a,b)=>a+b,0);
 const largest=Math.max(...areas),smallest=Math.min(...areas);
 return Math.max((side*side*largest)/(sum*sum),(sum*sum)/(side*side*smallest));
}

function placeRow<T>(row:Weighted<T>[],rect:Rect,out:Map<T,Rect>):Rect{
 const area=row.reduce((sum,item)=>sum+item.area,0);
 if(rect.width>=rect.height){
  const stripWidth=area/rect.height;
  let y=rect.y;
  for(const item of row){
   const height=item.area/stripWidth;
   out.set(item.tile,{x:rect.x,y,width:stripWidth,height});
   y+=height;
  }
  return {x:rect.x+stripWidth,y:rect.y,width:Math.max(0,rect.width-stripWidth),height:rect.height};
 }
 const stripHeight=area/rect.width;
 let x=rect.x;
 for(const item of row){
  const width=item.area/stripHeight;
  out.set(item.tile,{x,y:rect.y,width,height:stripHeight});
  x+=width;
 }
 return {x:rect.x,y:rect.y+stripHeight,width:rect.width,height:Math.max(0,rect.height-stripHeight)};
}

/** Squarified treemap. Every holding receives a rectangle and all rectangles fill the same fixed panel. */
export function layoutInvestmentTreemap<T extends {change:number|null}>(tiles:readonly T[]):InvestmentTreemapItem<T>[] {
 if(!tiles.length)return [];
 const sorted=[...tiles].map(tile=>({tile,weight:investmentHeatWeight(tile.change),area:investmentHeatWeight(tile.change)})).sort((a,b)=>b.area-a.area);
 const total=sorted.reduce((sum,item)=>sum+item.area,0);
 for(const item of sorted)item.area=item.area/total*10000;
 let remaining=[...sorted],rect:Rect={x:0,y:0,width:100,height:100};
 const placed=new Map<T,Rect>();
 while(remaining.length&&rect.width>0&&rect.height>0){
  const row:Weighted<T>[]=[];
  const side=Math.min(rect.width,rect.height);
  while(remaining.length){
   const candidate=remaining[0];
   if(!row.length||worst([...row,candidate],side)<=worst(row,side)){
    row.push(candidate);remaining=remaining.slice(1);
   }else break;
  }
  rect=placeRow(row,rect,placed);
 }
 return sorted.map(item=>{
  const rect=placed.get(item.tile)??{x:0,y:0,width:0,height:0};
  return {...item,area:item.area/10000,rect};
 });
}
