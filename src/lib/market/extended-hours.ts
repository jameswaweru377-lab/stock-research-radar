import {lastCompletedSipSession,marketSessionDate,marketSessionState} from "../studio/market-session";
import {isExtendedPhase,stockBarDate,stockBarSession,type ExtendedObservation} from "./stock-chart-session";
import type {ChartBar} from "./chart-intervals";

const minute=60_000,day=86400000;
export function extendedHoursWindow(session:string,now=new Date()){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(session)||session!==lastCompletedSipSession(now))return null;
 const cutoff=Math.floor((now.valueOf()-15*minute)/minute)*minute-1;
 const anchor=Date.parse(session+"T00:00:00Z");
 const phase=marketSessionState(now),today=marketSessionDate(now);
 // New York 20:00 lies at 00:00/01:00 UTC the next day. 02:00 UTC
 // covers both offsets and remains stable through weekends/closed hours.
 const pastEnd=anchor+day+2*60*minute;
 const premarket=["pre-market","regular","after-hours"].includes(phase)&&today!==null&&today>session&&Date.parse(today+"T00:00:00Z")-anchor<=7*day?today:null;
 // Keep the latest pre-market reading during regular hours until the new
 // completed official close becomes available. Do not scan current regular bars.
 const opening=premarket?Date.parse(premarket+(stockBarSession(premarket+"T13:30:00Z")==="regular"?"T13:30:00Z":"T14:30:00Z")):null;
 const end=opening===null?Math.min(cutoff,pastEnd):Math.min(cutoff,opening-1);
 if(end<=anchor)return null;
 return {session,premarket,start:new Date(anchor).toISOString(),end:new Date(end).toISOString()};
}
export function extendedObservation(bars:readonly ChartBar[],session:string,premarket:string|null):ExtendedObservation|null{
 const pick=(phase:"pre-market"|"after-hours",date:string)=>bars.findLast(b=>stockBarSession(b.timestamp)===phase&&stockBarDate(b.timestamp)===date);
 const pre=premarket?pick("pre-market",premarket):undefined;
 const after=pick("after-hours",session);
 const b=pre??after;
 return b?{phase:pre?"pre-market":"after-hours",timestamp:b.timestamp,price:b.close,session:stockBarDate(b.timestamp)!}:null;
}
export function filterExtendedBars(bars:readonly ChartBar[],session:string,premarket:string|null){
 return bars.filter(b=>{const date=stockBarDate(b.timestamp),phase=stockBarSession(b.timestamp);return isExtendedPhase(phase)&&(date===session||phase==="pre-market"&&date===premarket);});
}
export const shouldRefreshExtended=(now=new Date())=>[now,new Date(now.valueOf()-900000)].some(t=>["pre-market","after-hours"].includes(marketSessionState(t)));
export type ExtendedHoursReading={status:"ok";symbol:string;session:string;bars:ChartBar[];observation:ExtendedObservation|null;source:string};

/** Whether an extended-hours reading is still news. Once the regular session has run past the 15-minute data
 * delay, the live regular price is the price: a morning pre-market quote (or last night's after-hours one) is
 * then stale and must not be shown as the current pre-market move. */
export function extendedReadingIsCurrent(obs:Pick<ExtendedObservation,"phase">,now=new Date()){
 const state=marketSessionState(now),settled=marketSessionState(new Date(now.valueOf()-20*minute));
 if(state==="regular"&&settled==="regular")return false;
 if(obs.phase==="pre-market")return state==="pre-market"||state==="regular";
 return true;
}
