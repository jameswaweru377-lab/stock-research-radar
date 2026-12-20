import type {MarketMoversResult} from "./market/alpaca-movers";

export function isResearchDate(value:string):boolean {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value+"T12:00:00Z");
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
export function sessionDateLabel(value:string|null|undefined) {
 return value&&isResearchDate(value)
  ?new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",weekday:"short",day:"numeric",month:"short",year:"numeric"}).format(new Date(value+"T12:00:00Z"))
  :null;
}
export function moverSessionLabel(session:MarketMoversResult["session"],date:string|null){
 const labels={"last-completed":"Last U.S. session",regular:"Regular U.S. session","pre-market":"Before hours","after-hours":"After hours",overnight:"Overnight"};
 return labels[session]+" · "+(sessionDateLabel(date)??"Date unavailable");
}
/** Published factor ranks are fractions between zero and one. Display as on the company card. */
export function rankFactorLabel(scores:Record<string,number>,labels:Record<string,string>){
 const factors=Object.entries(scores).filter(([key,v])=>Object.hasOwn(labels,key)&&labels[key]&&Number.isFinite(v)&&v>=0&&v<=1);
 if(!factors.length)return null;
 const max=Math.max(...factors.map(([,v])=>v));
 const names=factors.filter(([,v])=>v===max).map(([key])=>labels[key]);
 return (names.length===1?"Highest factor: ":"Highest factors: ")+names.join(", ")+" ("+Math.round(max*100)+"/100)";
}
export function watchlistState(status:"loading"|"ready"|"unavailable",count:number){
 if(status==="loading")return "Loading your watchlist…";
 if(status==="unavailable")return "Watchlist unavailable. Try again shortly.";
 return count?null: "Save the stocks you want to follow and they will show here.";
}
