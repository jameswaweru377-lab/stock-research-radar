import {matchesListingFilters,parseListingFilters,listingFilterParams,searchRank} from "./listing-browser";
import type {SessionFacts,MarketContext} from "../facts";
import {marketSessionState,marketSessionTradingDate} from "../studio/market-session";
export const phases=["pre-market","after-hours","overnight"] as const;
export type Phase=typeof phases[number];
export type SnapshotPhase=Phase|"regular";
export const isSnapshotPhase=(v:unknown):v is SnapshotPhase=>v==="regular"||isPhase(v);
export const isPhase=(value:unknown):value is Phase=>phases.some(p=>p===value);
export const phaseLabels={regular:"Regular","pre-market":"Pre-market","after-hours":"After hours",overnight:"Overnight"} as const;
export type ExtendedRow={symbol:string;name:string;etf?:boolean;sector?:string;marketCap?:number;sparkline?:number[];facts?:SessionFacts;price:number;high:number;low:number;volume:number;dollarVolume:number;trades:number;firstBar:string;lastBar:string;regularClose:number|null;change:number|null;gap:number|null};
export type ExtendedFile={version:1;marketContext?:MarketContext;sectors?:string[];phase:SnapshotPhase;session:string;source:string;asOf:string;retrievedAt:string;symbolsWithTrades:number;total:number;coverage:number;status:"ok"|"unavailable";reason?:string;rows:ExtendedRow[];orders:Record<Exclude<Sort,"normalDayVolume">,number[]>&{normalDayVolume?:number[]}};
export type Sort="change"|"volume"|"dollarVolume"|"normalDayVolume";
export type ExtendedPage=Omit<ExtendedFile,"orders"|"rows">&{rows:ExtendedRow[];page:number;pages:number;matches:number};
export const thin=(r:ExtendedRow)=>r.dollarVolume<50000||r.trades<20;
export function phaseWindow(now:Date){
 const delayed=new Date(now.valueOf()-15*60000-1);
 const phase=marketSessionState(delayed),session=marketSessionTradingDate(delayed);
 if(!isSnapshotPhase(phase)||!session)return null;
 const same=(t:number)=>marketSessionState(new Date(t))===phase&&marketSessionTradingDate(new Date(t))===session;
 let start=Math.floor(delayed.valueOf()/900000)*900000;
 while(same(start-900000))start-=900000;
 let finish=start;while(same(finish))finish+=900000;
 const end=Math.min(finish,Math.floor((now.valueOf()-15*60000)/900000)*900000);
 return end>start?{phase,session,start,end,finished:end===finish}:null;
}
/** Full window of one phase for one trading date (15-minute grid), if it has finished by now−15 min. */
export function finishedWindow(phase:Phase,session:string,now:Date){
 const step=900000,cutoff=now.valueOf()-step;
 const inPhase=(t:number)=>marketSessionState(new Date(t))===phase&&marketSessionTradingDate(new Date(t))===session;
 const last=Date.parse(session+"T00:00:00Z")+36*3600000;let t=last-48*3600000;
 while(t<last&&!inPhase(t))t+=step;
 if(t>=last)return null;
 let finish=t;while(inPhase(finish))finish+=step;
 return finish<=cutoff?{phase,session,start:t,end:finish,finished:true}:null;
}
export function rankedOrders(rows:ExtendedRow[]):ExtendedFile["orders"]{
 const base=Object.fromEntries((["change","volume","dollarVolume"] as const).map(key=>[key,rows.map((_,i)=>i).sort((a,b)=>(rows[b][key]??-Infinity)-(rows[a][key]??-Infinity)||rows[a].symbol.localeCompare(rows[b].symbol))])) as ExtendedFile["orders"];
 return {...base,normalDayVolume:rows.map((_,i)=>i).sort((a,b)=>(rows[b].facts?.normalDayVolume.value??-1)-(rows[a].facts?.normalDayVolume.value??-1)||rows[a].symbol.localeCompare(rows[b].symbol))};
}
export function extendedPage(file:ExtendedFile,params:URLSearchParams):ExtendedPage{
 const sort=params.get("sort")==="normalDayVolume"?"normalDayVolume":params.get("sort")==="volume"?"volume":params.get("sort")==="dollarVolume"?"dollarVolume":"change";
 const quick=params.get("quick"),q=(params.get("q")??"").trim().toLowerCase().slice(0,80);
 const order=file.orders[quick==="active"?"dollarVolume":sort]??file.orders.change;
 const indexes=quick==="losers"&&sort==="change"?[...order].reverse():order;
 const filters=parseListingFilters(Object.fromEntries(params));
 // Typing a ticker exactly shows that stock even when its trading was too thin for the default list, and puts it first.
 const exact=(r:ExtendedRow)=>q!==""&&r.symbol.toLowerCase()===q;
 const matches=indexes.map(i=>file.rows[i]).filter(r=>(!Object.keys(listingFilterParams(filters)).length||matchesListingFilters(r,filters))&&(params.get("thin")==="1"||!thin(r)||exact(r))&&(!q||r.symbol.toLowerCase().includes(q)||r.name.toLowerCase().includes(q))&&(quick==="gainers"?r.change!==null&&r.change>0:quick==="losers"?r.change!==null&&r.change<0:true))
  .map((r,i)=>({r,i})).sort((a,b)=>searchRank(a.r.symbol,q)-searchRank(b.r.symbol,q)||a.i-b.i).map(x=>x.r);
 const pages=Math.max(1,Math.ceil(matches.length/30)),requested=Number(params.get("page")),page=Math.max(1,Math.min(pages,Number.isSafeInteger(requested)?requested:1));
 const {rows:_,orders:__,...meta}=file;void _;void __;
 return {...meta,rows:matches.slice((page-1)*30,page*30),page,pages,matches:matches.length};
}
