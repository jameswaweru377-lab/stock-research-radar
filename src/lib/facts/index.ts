/** Shared read-only market observations. Null is never interpreted as zero. */
export type FactStatus="ok"|"unavailable"|"stale";
export type Fact<U extends string>={value:number|null;unit:U;source:string;asOf:string|null;status:FactStatus};
export type ChangeFact=Fact<"percent">;
export type RelativeVolumeFact=Fact<"multiple">;
export type NormalDayVolumeFact=Fact<"percent of normal day">;
export type DollarVolumeFact=Fact<"USD">;
export type VolumeFact=Fact<"shares">;
export type SessionFacts={gap?:ChangeFact;spread?:ChangeFact;sharpDrop?:Fact<"observed">;opening?:Fact<"observed">;sharesOutstanding?:import("./issuer").SharesOutstandingFact;news?:import("./issuer").NewsFact;risk?:import("./mover-risk").MoverRisk;change:ChangeFact;volume:VolumeFact;relativeVolume:RelativeVolumeFact;normalDayVolume:NormalDayVolumeFact;dollarVolume:DollarVolumeFact};
export type MarketContext={spy:ChangeFact;qqq:ChangeFact;sectors:Record<string,ChangeFact>};
export function fact<U extends string>(value:number|null|undefined,unit:U,source:string,asOf:string|null,stale=false):Fact<U>{
 const valid=typeof value==="number"&&Number.isFinite(value)&&!!asOf&&Number.isFinite(Date.parse(asOf));
 return {value:valid?value:null,unit,source,asOf,status:valid?(stale?"stale":"ok"):"unavailable"};
}
export const relativeVolume=(volume:number|null|undefined,baseline:number|null|undefined)=>volume!=null&&baseline!=null&&Number.isFinite(volume)&&volume>=0&&Number.isFinite(baseline)&&baseline>0?Number.isFinite(volume/baseline)?volume/baseline:null:null;
export const normalDayVolume=(volume:number|null|undefined,baseline:number|null|undefined)=>{const ratio=relativeVolume(volume,baseline);return ratio===null||!Number.isFinite(ratio*100)?null:ratio*100};
export const estimateDollarVolume=(price:number|null|undefined,volume:number|null|undefined)=>price!=null&&volume!=null&&Number.isFinite(price)&&price>0&&Number.isFinite(volume)&&volume>=0&&Number.isFinite(price*volume)?price*volume:null;
export function averageDailyVolume(volumes:readonly number[],count=20){return Number.isInteger(count)&&count>0&&volumes.length===count&&volumes.every(v=>Number.isFinite(v)&&v>=0)?volumes.reduce((a,b)=>a+b,0)/count:null;}
export function median(values:readonly number[]){const valid=values.filter(Number.isFinite).sort((a,b)=>a-b),m=Math.floor(valid.length/2);return !valid.length?null:valid.length%2?valid[m]:(valid[m-1]+valid[m])/2;}
