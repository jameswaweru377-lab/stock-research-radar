import {lastCompletedSipSession,marketSessionState,marketSessionTradingDate,regularCloseTime,previousMarketSessionDate} from "./market-session";
import type {WhyBar,WhyWindow} from "./why-moving";
const clock=new Intl.DateTimeFormat("en-GB",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export function exchangeTime(date:string,hhmm:string){
 const initial=Date.parse(date+"T"+hhmm+":00Z");
 const parts=clock.format(new Date(initial)).split(":").map(Number);
 const [h,m]=hhmm.split(":").map(Number);
 return initial+(h*60+m-parts[0]*60-parts[1])*60000;
}
/** Use the last completed SIP session outside a regular session, otherwise a bounded delayed regular window. */
export function analysisWindow(now:Date):{date:string;window:WhyWindow;completed:boolean}|null{
 const current=marketSessionTradingDate(now),cutoff=Math.floor((now.valueOf()-900000)/60000)*60000;
 if(marketSessionState(now)==="regular"&&current){
  const open=exchangeTime(current,"09:30");
  if(cutoff>=open+10*60000)return {date:current,completed:false,window:{start:Math.max(open,cutoff-3600000),end:cutoff,label:"Regular session "+current+" · delayed observation",source:"Alpaca SIP, split-adjusted, at least 15 min delayed"}};
 }
 const date=lastCompletedSipSession(now);
 if(!date)return null;
 return {date,completed:true,window:{start:exchangeTime(date,"09:30"),end:exchangeTime(date,regularCloseTime(date)),label:"Completed session "+date,source:"Alpaca SIP, split-adjusted daily closes"}};
}
export function sessionCloses(bars:readonly WhyBar[],date:string){
 const prior=previousMarketSessionDate(new Date(date+"T17:00:00Z"));
 const last=bars.find(b=>b.timestamp.slice(0,10)===date),prev=bars.find(b=>b.timestamp.slice(0,10)===prior);
 return last&&prev&&last.close>0&&prev.close>0&&Number.isFinite(last.close)&&Number.isFinite(prev.close)?{previousClose:prev.close,closingPrice:last.close}:{};
}
