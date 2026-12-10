import {fact,type Fact} from "./index";
export type TrendFact=Fact<"percent">;
export function trendDistance(bars:readonly {timestamp:string;close:number}[],count:50|200,source:string,expectedDate:string|null):TrendFact{
 const sample=bars.slice(-count),last=sample.at(-1),asOf=last?.timestamp??null;
 const valid=sample.length===count&&sample.every((b,i)=>Number.isFinite(b.close)&&b.close>0&&Number.isFinite(Date.parse(b.timestamp))&&(!i||b.timestamp.slice(0,10)>sample[i-1].timestamp.slice(0,10)));
 const average=valid?sample.reduce((sum,b)=>sum+b.close,0)/count:0;
 return fact(valid&&average>0?(last!.close/average-1)*100:null,"percent",source,asOf,!!expectedDate&&asOf?.slice(0,10)!==expectedDate);
}
