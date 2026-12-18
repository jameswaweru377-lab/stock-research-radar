import type {AlertRow} from "./delivery";
import {marketSessionTradingDate,marketSessionState,previousMarketSessionDate} from "../studio/market-session";
import {easternInstant,upcomingEvents,scheduleChecked} from "../copilot/events";
import type {ExtendedFile,ExtendedRow,SnapshotPhase} from "../market/extended-listings";
import {thin} from "../market/extended-listings";
import {parseLevels,type PriceLevel} from "./levels";
import {strongFallPct} from "../market/strong-but-down";
export type Settings={watchlist:boolean;runners:boolean;momentum:boolean;events:boolean;digests:boolean;watchlistPct:number;runnerPct:number;minDollarVolume:number;quietStart:string;quietEnd:string;dailyLimit:number;telegram:boolean;phonePush:boolean;levels:PriceLevel[]};
export const defaults:Settings={watchlist:true,runners:true,momentum:true,events:true,digests:true,watchlistPct:3,runnerPct:10,minDollarVolume:1000000,quietStart:"00:30",quietEnd:"06:30",dailyLimit:15,telegram:true,phonePush:true,levels:[]};
export function parseSettings(input:unknown):Settings|null{
 if(!input||typeof input!=="object")return null;
 const s={phonePush:true,momentum:true,...input} as Settings;
 const levels=parseLevels((input as {levels?:unknown}).levels);if(!levels)return null;
 if(!(["watchlist","runners","momentum","events","digests","telegram","phonePush"] as const).every(k=>typeof s[k]==="boolean"))return null;
 if(![s.watchlistPct,s.runnerPct].every(n=>Number.isFinite(n)&&n>=1&&n<=100)||!Number.isFinite(s.minDollarVolume)||s.minDollarVolume<1000000||s.minDollarVolume>1e12||!Number.isInteger(s.dailyLimit)||s.dailyLimit<0||s.dailyLimit>15||![s.quietStart,s.quietEnd].every(x=>typeof x==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x)))return null;
 return {...Object.fromEntries(Object.keys(defaults).map(k=>[k,s[k as keyof Settings]])),levels} as Settings;
}
export type Snapshot=Omit<ExtendedFile,"orders">;
export type History={symbol:string|null;kind:string;created_at:string;data:{change?:number;session?:string;phase?:string};dedupe_key:string};
const symbolOk=(s:string)=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(s);
const number=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n);
const age=(now:Date,asOf:string)=>now.valueOf()-Date.parse(asOf);
export function fresh(s:Snapshot,now:Date){return s.status==="ok"&&age(now,s.asOf)>=0&&age(now,s.asOf)<=45*60000&&Array.isArray(s.rows)&&s.source===(s.phase==="overnight"?"Alpaca BOATS":"Alpaca SIP")}
const valid=(r:ExtendedRow)=>symbolOk(r.symbol)&&number(r.change)&&number(r.price)&&r.price>0&&number(r.dollarVolume)&&number(r.trades);
const signed=(n:number)=>(n>=0?"+":"")+n.toFixed(2)+"%";
const delay=(phase:SnapshotPhase)=>phase==="overnight"?"Overnight · BOATS":"15 min delayed";
export function quiet(now:Date,s:Settings){const local=new Date(now.valueOf()+3*3600000).toISOString().slice(11,16);return s.quietStart===s.quietEnd?false:s.quietStart<s.quietEnd?local>=s.quietStart&&local<s.quietEnd:local>=s.quietStart||local<s.quietEnd}
export function digestSlot(now:Date){
 const date=marketSessionTradingDate(now);if(!date)return null;
 for(const [kind,clock] of [["pre-market","08:30"],["overnight","23:30"]] as const){
  const day=kind==="overnight"?new Date(Date.parse(date+"T00:00:00Z")-86400000).toISOString().slice(0,10):date;
  const at=Date.parse(easternInstant(day,clock));
  if(now.valueOf()>=at&&now.valueOf()<at+900000)return {kind,date};
 }
 return null;
}
export function candidates(now:Date,settings:Settings,watchlist:string[],snapshots:Snapshot[],history:History[],strong:string[]=[]):AlertRow[]{
 const out:AlertRow[]=[],tracked=new Set(watchlist.filter(symbolOk)),seen=new Set(history.map(h=>h.dedupe_key));
 const add=(r:AlertRow)=>{if(!seen.has(r.dedupe_key)){seen.add(r.dedupe_key);out.push(r)}};
 const phase=marketSessionState(now),session=marketSessionTradingDate(now);
 const current=snapshots.find(s=>s.phase===phase&&s.session===session&&fresh(s,now));
 const cooled=(symbol:string)=>history.some(h=>h.symbol===symbol&&age(now,h.created_at)>=0&&age(now,h.created_at)<90*60000);
 const row=(r:ExtendedRow,kind:"watchlist-move"|"runner",key:string):AlertRow=>({kind,symbol:r.symbol,title:r.symbol+" "+signed(r.change!),body:r.symbol+" "+signed(r.change!)+" "+current!.phase+" ($"+r.price.toFixed(2)+"). "+delay(current!.phase)+". Have a look.",url:"/stocks/"+r.symbol,dedupe_key:key,data:{source:current!.source,asOf:current!.asOf,phase:current!.phase,session:current!.session,change:r.change,price:r.price,dollarVolume:r.dollarVolume,trades:r.trades}});
 if(current){
  const rows=current.rows.filter(valid);
  if(settings.watchlist)for(const r of rows.filter(r=>tracked.has(r.symbol)&&Math.abs(r.change!)>=settings.watchlistPct)){
   if(cooled(r.symbol))continue;
   const prev=history.filter(h=>h.kind==="watchlist-move"&&h.symbol===r.symbol&&h.data.session===session&&h.data.phase===phase&&number(h.data.change)).sort((a,b)=>b.created_at.localeCompare(a.created_at))[0];
   if(prev&&Math.sign(r.change!)===Math.sign(prev.data.change!)&&Math.abs(r.change!)<Math.abs(prev.data.change!)+settings.watchlistPct)continue;
   add(row(r,"watchlist-move","watchlist:"+r.symbol+":"+session+":"+phase+":"+Math.sign(r.change!)+":"+Math.floor(Math.abs(r.change!)/settings.watchlistPct)));
  }
  // A strong company (big, profitable, growing sales) falling hard today. Information only: "something to research", never a buy call.
  const strongSet=new Set(strong);
  if(settings.runners&&phase==="regular")for(const r of rows.filter(r=>strongSet.has(r.symbol)&&r.change!<=-strongFallPct&&r.dollarVolume>=settings.minDollarVolume).sort((a,b)=>a.change!-b.change!).slice(0,5)){
   add({kind:"runner",symbol:r.symbol,title:r.symbol+" fell "+Math.abs(r.change!).toFixed(1)+"% today",body:r.symbol+" is a strong company (profitable, growing sales) and is down "+Math.abs(r.change!).toFixed(1)+"% today ($"+r.price.toFixed(2)+", 15 min delayed). Something to research, not a signal to buy.",url:"/stocks/"+r.symbol,dedupe_key:"strong-drop:"+r.symbol+":"+session,data:{source:current!.source,asOf:current!.asOf,change:r.change!,session:session??"",phase}});
  }
  if(settings.runners)for(const r of rows.filter(r=>Math.abs(r.change!)>=settings.runnerPct&&r.dollarVolume>=settings.minDollarVolume&&r.trades>=200&&!cooled(r.symbol)&&!out.some(a=>a.symbol===r.symbol)).sort((a,b)=>b.dollarVolume-a.dollarVolume)){
   if(out.filter(a=>a.kind==="runner").length>=5)break;
   add(row(r,"runner","runner:"+r.symbol+":"+session+":"+phase));
  }
 }
 if(settings.events){
  for(const symbol of ["",...tracked])for(const e of upcomingEvents(symbol,now)){
   if(("tentative" in e&&e.tentative)||Date.parse(e.at)-now.valueOf()<15*60000||Date.parse(e.at)-now.valueOf()>30*60000)continue;
   if(symbol&&e.source!=="Official issuer"||!symbol&&e.source==="Official issuer")continue;
   add({kind:"event",...(symbol?{symbol}:{}),title:e.title,body:"Scheduled at "+e.at+" · "+e.source+". Have a look.",url:symbol?"/stocks/"+symbol:"/market-analysis",dedupe_key:"event:"+symbol+":"+e.title+":"+e.at,data:{source:e.source,asOf:scheduleChecked+"T00:00:00Z",eventAt:e.at,url:e.url}});
  }
 }
 const slot=digestSlot(now);
 if(settings.digests&&slot){
  const s=snapshots.find(s=>s.phase===slot.kind&&s.session===slot.date&&fresh(s,now));
  if(s){
   const rows=s.rows.filter(r=>valid(r)&&!thin(r));
   const gain=rows.filter(r=>r.change!>0).sort((a,b)=>b.change!-a.change!).slice(0,5),loss=rows.filter(r=>r.change!<0).sort((a,b)=>a.change!-b.change!).slice(0,5);
   const wl=s.rows.filter(r=>valid(r)&&tracked.has(r.symbol)&&Math.abs(r.change!)>=2).slice(0,25);
   const format=(rs:ExtendedRow[])=>rs.map(r=>r.symbol+" "+signed(r.change!)).join(", ")||"None";
   const previous=slot.kind==="overnight"?previousMarketSessionDate(new Date(slot.date+"T12:00:00Z")):null;
   const after=snapshots.find(s=>s.phase==="after-hours"&&s.session===previous&&fresh(s,now));
   add({kind:"digest",title:slot.kind==="pre-market"?"Pre-market movers":"Overnight & after hours",body:"Gainers: "+format(gain)+"; Losers: "+format(loss)+"; Watchlist: "+format(wl)+". "+delay(s.phase)+(slot.kind==="overnight"&&!after?". After-hours data unavailable or stale.":"."),url:"/market-analysis",dedupe_key:"digest:"+slot.kind+":"+slot.date,data:{source:s.source,asOf:s.asOf,gainers:gain.map(r=>({symbol:r.symbol,change:r.change})),losers:loss.map(r=>({symbol:r.symbol,change:r.change})),watchlist:wl.map(r=>({symbol:r.symbol,change:r.change}))}});
  }
 }
 return out;
}
