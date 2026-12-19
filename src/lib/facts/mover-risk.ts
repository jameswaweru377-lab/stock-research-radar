/**
 * Why a stock may be moving and what to watch out for, from public records only:
 * SEC filings (data.sec.gov submissions and companyfacts) and Alpaca corporate actions.
 * Descriptive notes; never a buy or sell instruction.
 */
import type {SessionFacts} from "./index";
import {likelyDataError} from "../market/mover-data-check";
export type FilingNote={form:string;date:string;items:string[];label:string;url:string};
export type MoverRisk={
 checkedAt:string;source:string;
 /** Filings on the session date or the trading day before it: a likely reason for the move. */
 recent:FilingNote[];
 /** Latest registration or prospectus for selling new shares within 90 days (dilution risk). */
 shareSale:FilingNote|null;
 /** 8-K Item 3.01 (notice of delisting or failure to meet a listing rule) within 180 days. */
 delisting:FilingNote|null;
 /** Latest full-year net income below zero (SEC companyfacts); null when not reported. */
 lossMaking:boolean|null;
 lossYear:string|null;
 /** Reverse split within the last 365 days (Alpaca corporate actions); null when none or unknown. */
 reverseSplit:{date:string;ratio:string}|null;
 /** Final IPO prospectus (424B1/424B4) within 120 days, with no annual or quarterly report filed before it: a new listing. */
 newListing?:FilingNote|null;
};

const ITEM_LABELS:Record<string,string>={
 "1.01":"Agreement","1.02":"Agreement ended","1.03":"Bankruptcy","2.01":"Deal completed","2.02":"Results","2.03":"New debt",
 "2.05":"Cost cuts","2.06":"Write-down","3.01":"Delisting notice","3.02":"Unregistered share sale","3.03":"Shareholder rights change",
 "4.01":"Auditor change","4.02":"Restated results","5.01":"Control change","5.02":"Executive change","5.03":"Charter change",
 "5.07":"Shareholder vote","7.01":"Announcement","8.01":"Announcement",
};
const SHARE_SALE=/^(S-1|S-1\/A|S-3|S-3\/A|F-1|F-1\/A|F-3|F-3\/A|424B\d)$/;
const day=86400000;

export function filingLabel(form:string,items:readonly string[]):string{
 if(form==="8-K"||form==="8-K/A"){
  const named=items.filter(i=>i!=="9.01").map(i=>ITEM_LABELS[i]).filter(Boolean);
  return named.length?[...new Set(named)].join(", "):"Company update";
 }
 if(form==="6-K")return "Foreign company report";
 if(SHARE_SALE.test(form))return form.startsWith("424B")?"Share offering prospectus":"Share sale registration";
 if(form==="10-Q")return "Quarterly report";
 if(form==="10-K"||form==="20-F")return "Annual report";
 if(form==="SC 13D"||form==="SC 13G"||form==="SC 13D/A"||form==="SC 13G/A")return "Large holder filing";
 return form;
}

type Recent={form?:unknown[];filingDate?:unknown[];items?:unknown[];accessionNumber?:unknown[];primaryDocument?:unknown[]};
/** Recent filings, share-sale filings and delisting notices from a data.sec.gov submissions document.
 * since = the trading day before the session (filings on or after it count as "recent"). */
export function filingNotes(submissions:unknown,since:string,now:Date){
 const s=submissions as {cik?:unknown;filings?:{recent?:Recent}}|null;
 const r=s?.filings?.recent,cik=Number(s?.cik);
 const out:{recent:FilingNote[];shareSale:FilingNote|null;delisting:FilingNote|null;newListing?:FilingNote}={recent:[],shareSale:null,delisting:null};
 if(!r||!Array.isArray(r.form))return out;
 let ipo:FilingNote|null=null,firstReport:string|null=null;
 const today=now.toISOString().slice(0,10),ipoFrom=new Date(now.valueOf()-120*day).toISOString().slice(0,10),saleFrom=new Date(now.valueOf()-90*day).toISOString().slice(0,10),delistFrom=new Date(now.valueOf()-180*day).toISOString().slice(0,10);
 for(let i=0;i<r.form.length;i++){
  const form=String(r.form[i]),date=String(r.filingDate?.[i]??"");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today)continue;
  const items=String(r.items?.[i]??"").split(",").map(x=>x.trim()).filter(Boolean);
  const acc=String(r.accessionNumber?.[i]??""),doc=String(r.primaryDocument?.[i]??"");
  const url=Number.isFinite(cik)&&cik>0&&/^\d{10}-\d{2}-\d{6}$/.test(acc)?`https://www.sec.gov/Archives/edgar/data/${cik}/${acc.replace(/-/g,"")}/${doc&&/^[\w.-]+$/.test(doc)?doc:acc+"-index.htm"}`:"";
  const note={form,date,items,label:filingLabel(form,items),url};
  if(date>=since&&(form.startsWith("8-K")||form==="6-K"||SHARE_SALE.test(form)||form.startsWith("SC 13")))out.recent.push(note);
  if(!out.shareSale&&SHARE_SALE.test(form)&&date>=saleFrom)out.shareSale=note;
  if(!out.delisting&&form.startsWith("8-K")&&items.includes("3.01")&&date>=delistFrom)out.delisting=note;
  if(/^424B[14]$/.test(form)&&date>=ipoFrom&&(!ipo||date<ipo.date))ipo=note;
  if(/^(10-K|10-Q|20-F|40-F)$/.test(form)&&(!firstReport||date<firstReport))firstReport=date;
 }
 if(ipo&&!(firstReport&&firstReport<ipo.date))out.newListing=ipo;
 out.recent.sort((a,b)=>b.date.localeCompare(a.date));out.recent=out.recent.slice(0,4);
 return out;
}

type Point={val?:unknown;fy?:unknown;fp?:unknown;form?:unknown;end?:unknown;start?:unknown;filed?:unknown};
/** Latest full-year net income (10-K/20-F, FY, a ~12-month period) from SEC companyfacts. */
export function latestAnnualNetIncome(companyfacts:unknown):{value:number;end:string}|null{
 const facts=(companyfacts as {facts?:Record<string,Record<string,{units?:Record<string,Point[]>}>>}|null)?.facts;
 if(!facts)return null;
 let best=null as {value:number;end:string;filed:string}|null;
 for(const taxonomy of ["us-gaap","ifrs-full"])for(const tag of ["NetIncomeLoss","ProfitLoss","ProfitLossAttributableToOwnersOfParent"]){
  const units=facts[taxonomy]?.[tag]?.units;if(!units)continue;
  for(const points of Object.values(units))for(const p of points??[]){
   const form=String(p.form??""),end=String(p.end??""),start=String(p.start??""),value=Number(p.val);
   if(!/^(10-K|20-F|40-F)/.test(form)||p.fp!=="FY"||!Number.isFinite(value)||!end||!start)continue;
   const span=(Date.parse(end)-Date.parse(start))/day;if(!(span>330&&span<400))continue;
   const filed=String(p.filed??"");
   if(!best||end>best.end||(end===best.end&&filed>best.filed))best={value,end,filed};
  }
  if(best)break;
 }
 return best?{value:best.value,end:best.end}:null;
}

type Action={symbol?:unknown;old_rate?:unknown;new_rate?:unknown;ex_date?:unknown;process_date?:unknown};
/** Latest reverse split per symbol within 365 days from an Alpaca /v1/corporate-actions response. */
export function reverseSplits(payload:unknown,now:Date):Record<string,{date:string;ratio:string}>{
 const list=((payload as {corporate_actions?:{reverse_splits?:Action[]}}|null)?.corporate_actions?.reverse_splits)??[];
 const from=new Date(now.valueOf()-365*day).toISOString().slice(0,10),today=now.toISOString().slice(0,10),out:Record<string,{date:string;ratio:string}>={};
 for(const a of list){
  const symbol=String(a.symbol??""),date=String(a.ex_date??a.process_date??""),oldRate=Number(a.old_rate),newRate=Number(a.new_rate);
  if(!symbol||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<from||date>today||!(oldRate>0)||!(newRate>0))continue;
  const ratio=`1-for-${Math.round(oldRate/newRate*100)/100}`;
  if(!out[symbol]||date>out[symbol].date)out[symbol]={date,ratio};
 }
 return out;
}

export type RiskNote={kind:"loss"|"sale"|"delisting"|"reverse-split"|"few-shares"|"tiny"|"fade"|"data"|"new";label:string;detail:string;url?:string};
const pretty=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
/** Plain-English risk notes for one stock. sharesOutstanding and marketCap are optional. */
export function riskNotes(risk:MoverRisk|null|undefined,shares?:number|null,marketCap?:number|null):RiskNote[]{
 const out:RiskNote[]=[];
 if(risk?.newListing)out.push({kind:"new",label:"New listing "+pretty(risk.newListing.date).replace(/ \d{4}$/,""),detail:"Listed on the stock market around "+pretty(risk.newListing.date)+" (final IPO prospectus filed then). With almost no price history, new listings often swing hard in their first weeks.",url:risk.newListing.url||undefined});
 if(risk?.lossMaking)out.push({kind:"loss",label:"Loss-making",detail:"Lost money in its latest full year"+(risk.lossYear?" (to "+pretty(risk.lossYear)+")":"")+", per its SEC filings."});
 if(risk?.shareSale)out.push({kind:"sale",label:"Share sale filed "+pretty(risk.shareSale.date).replace(/ \d{4}$/,""),detail:risk.shareSale.label+" ("+risk.shareSale.form+") filed "+pretty(risk.shareSale.date)+": the company may sell new shares, which can push the price down.",url:risk.shareSale.url||undefined});
 if(risk?.delisting)out.push({kind:"delisting",label:"Delisting notice",detail:"Notice of delisting or of failing a listing rule (8-K Item 3.01) filed "+pretty(risk.delisting.date)+".",url:risk.delisting.url||undefined});
 if(risk?.reverseSplit)out.push({kind:"reverse-split",label:"Reverse split "+pretty(risk.reverseSplit.date).replace(/ \d{4}$/,""),detail:risk.reverseSplit.ratio+" reverse split on "+pretty(risk.reverseSplit.date)+". Often done to keep a listing after a long fall."});
 if(shares!=null&&shares>0&&shares<10_000_000)out.push({kind:"few-shares",label:"Few shares",detail:"Only about "+(shares/1e6).toFixed(1)+" million shares: a little buying or selling moves the price a lot."});
 if(marketCap!=null&&marketCap>0&&marketCap<50_000_000)out.push({kind:"tiny",label:"Tiny company",detail:"Worth about $"+(marketCap/1e6).toFixed(0)+" million in total."});
 return out;
}

/** Pre-registered test (docs/SMALL_STOCK_SPIKES_PREREGISTRATION.md): small or thinly traded US stocks that jumped
 * 20%+ in a day did worse than similar stocks afterwards in 2016–21, 2022–25 and 2026. */
export const JUMP_FADE={minJump:20,maxNormalDollars:25_000_000,nextDay:-0.0179,twentyDays:-0.0867,downNextDay:0.61};
/** A note for a 20%+ jump in a small or thinly traded stock. move is in percent (e.g. 35 for +35%).
 * normalDollars: usual traded value per day; marketCap is the fallback when it is unknown. */
export function jumpFadeNote(move:number|null|undefined,normalDollars:number|null|undefined,marketCap?:number|null):RiskNote|null{
 if(move==null||!Number.isFinite(move)||move<JUMP_FADE.minJump)return null;
 const small=normalDollars!=null&&Number.isFinite(normalDollars)&&normalDollars>0?normalDollars<JUMP_FADE.maxNormalDollars:marketCap!=null&&marketCap>0&&marketCap<300_000_000;
 if(!small)return null;
 return {kind:"fade",label:"Jumps like this often fade",detail:"In our test of small US stocks that jumped 20% or more in a day (2016–2026), they did worse than similar stocks afterwards: "+
  "about "+(JUMP_FADE.nextDay*100).toFixed(1)+"% the next day and "+(JUMP_FADE.twentyDays*100).toFixed(1)+"% over 20 days in 2022–2025, and "+Math.round(JUMP_FADE.downNextDay*100)+"% were down the next day. Bigger jumps fell back more. A historical average, not a forecast for this stock."};
}

export const sizeWord=(cap:number)=>cap<50e6?"tiny":cap<300e6?"micro":cap<2e9?"small":cap<10e9?"mid":"large";
type FactsRow={facts?:SessionFacts;price:number;volume?:number|null;turnover?:number|null;marketCap?:number};
/** Company value: the saved estimate, else price × shares reported to the SEC. */
export const capOf=(row:FactsRow)=>row.marketCap&&row.marketCap>0?row.marketCap:row.facts?.sharesOutstanding?.status==="ok"&&row.facts.sharesOutstanding.value&&row.price>0?row.facts.sharesOutstanding.value*row.price:null;
/** Usual traded value per day, from the usual volume. */
export const normalDollars=(row:FactsRow)=>{
  const f=row.facts,vol=f?.volume?.status==="ok"?f.volume.value:row.volume;
  if(vol==null||!(vol>0)||!(row.price>0))return null;
  if(f?.normalDayVolume?.status==="ok"&&f.normalDayVolume.value)return vol/(f.normalDayVolume.value/100)*row.price;
  if(f?.relativeVolume?.status==="ok"&&f.relativeVolume.value)return vol/f.relativeVolume.value*row.price;
  return null;
};
/** Every warning for one row, most serious first: likely data error, a jump that tends to fade, then the SEC and share notes. */
export function rowNotes(row:FactsRow,move:number|null):RiskNote[]{
  const cap=capOf(row),dataIssue=move===null?null:likelyDataError({percentChange:move,price:row.price,turnover:row.turnover??null}),fade=jumpFadeNote(move,normalDollars(row),cap);
  return [...(dataIssue?[{kind:"data" as const,label:"Check: likely data error",detail:"This move is probably not real: "+dataIssue+"."}]:[]),...(fade?[fade]:[]),...riskNotes(row.facts?.risk,row.facts?.sharesOutstanding?.status==="ok"?row.facts.sharesOutstanding.value:null,cap)];
}
