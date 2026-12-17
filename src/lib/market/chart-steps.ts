import type {Value} from "./chart-tools";

export const momentumKinds=[["is pushing up","Pushing up","#2fd07f"],["is losing steam","Losing steam","#5cbcf5"],["is pushing down","Pushing down","#ff6b6f"],["is letting up","Letting up","#ffbe0b"]] as const;
/** Which way a momentum step is going: above the floor rising or fading, below it falling or easing. Null without enough history. */
export function momentumKind(values:readonly Value[],i:number):0|1|2|3|null{
 const now=values[i],before=values[i-1];if(now==null)return null;
 return now>=0?(before==null||now>=before?0:1):(before==null||now<=before?2:3);
}
/** One stair step as a path: flat on the floor, round on its outer edge. */
export function stepPath(x:number,width:number,outer:number,floor:number){
 const r=Math.min(7,width/2,Math.abs(floor-outer)),s=outer<floor?1:-1;
 return `M${x} ${floor}V${outer+s*r}Q${x} ${outer} ${x+r} ${outer}H${x+width-r}Q${x+width} ${outer} ${x+width} ${outer+s*r}V${floor}Z`;
}
/** Top of the volume scale. One giant candle would flatten the rest, so it is cut off and labelled instead. */
export function volumeTop(volumes:readonly number[]){
 const [first=0,second=0]=[...volumes].sort((a,b)=>b-a);
 return Math.max(1e-12,second>0&&first>second*2?second*1.3:first);
}
/** Price range without one stray print: a wick may reach a third beyond the bodies before it is cut at the edge. */
export function readableRange(bars:readonly {open:number;high:number;low:number;close:number}[]){
 let low=Infinity,high=-Infinity,bodyLow=Infinity,bodyHigh=-Infinity;
 for(const b of bars){low=Math.min(low,b.low);high=Math.max(high,b.high);bodyLow=Math.min(bodyLow,b.open,b.close);bodyHigh=Math.max(bodyHigh,b.open,b.close);}
 const room=(bodyHigh-bodyLow)*.35;
 return room>0?{low:Math.max(low,bodyLow-room),high:Math.min(high,bodyHigh+room)}:{low,high};
}
/** About `count` round prices between two bounds. */
export function priceTicks(low:number,high:number,count:number){
 const rough=(high-low)/count,power=10**Math.floor(Math.log10(rough)),size=[1,2,2.5,5,10].map(k=>k*power).find(v=>v>=rough)??rough;
 const ticks:number[]=[];
 for(let k=Math.ceil(low/size);k*size<=high&&ticks.length<60;k++)ticks.push(Number((k*size).toPrecision(12)));
 return ticks;
}
