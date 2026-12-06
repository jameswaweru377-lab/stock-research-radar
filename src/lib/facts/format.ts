import type {Fact} from "./index";
export const factLabels={relativeVolume:"Relative volume",normalDayVolume:"Volume vs normal day",dollarVolume:"Dollar volume",change:"Change %"} as const;
export function formatFact(f:Fact<string>|null|undefined){
 if(!f||f.value===null||f.status==="unavailable")return "Unavailable";
 const n=f.value;
 const result=f.unit==="USD"?"$"+new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:2}).format(n):f.unit==="multiple"?n.toFixed(2)+"×":f.unit==="percent of normal day"?n.toFixed(1)+"% of a normal day":f.unit==="percent"?(n>0?"+":"")+n.toFixed(2)+"%":n.toLocaleString("en-US");
 return result+(f.status==="stale"?" · Stale":"");
}
export const factProvenance=(f:Fact<string>|null|undefined)=>f?f.source+" · "+(f.asOf??"Time unavailable"):"Saved listings · Time unavailable";
export function formatTrend(f:Fact<"percent">|undefined,days:number){
 return !f||f.value===null||f.status==="unavailable"?days+"-day average: Unavailable":(f.value>0?"Above":f.value<0?"Below":"At")+" "+days+"-day average · "+formatFact(f);
}
