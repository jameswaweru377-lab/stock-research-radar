import {normalizeCik} from "./normalize";
import type {SecCompanyFactsPayload,SecObservation,SecSubmissionPayload} from "./types";
import {cashToDebtScore,financialSic,reportedDebt} from "../portfolio-snowflake";

/**
 * The latest twelve months from one company's SEC facts, for the Snowflake's company measures.
 *
 * A flow figure (sales, profit, cash flow) for the latest twelve months is the last full fiscal year, plus the
 * year-to-date figure filed after it, less the same year-to-date figure a year earlier: the standard trailing-twelve-month
 * identity, using only reported totals. Without a later quarterly report it is the full year itself. The balance sheet is
 * the latest reported quarter or year end. Nothing is estimated, annualized or set to zero.
 */
export type LatestTwelveMonths={
 /** End of the twelve-month period every flow figure here covers. */
 end:string;
 growth:{percent:number;years:number;from?:number;to?:number}|null;
 netMargin:number|null;
 fcfMargin:number|null;
 balance:{date:string;liabilitiesToAssets:number;currentRatio:number;cashDebt?:number}|null;
 financial:boolean;
 sourceUrl:string;
};

const dayMs=86_400_000;
const periodicForms=/^(10-K|10-Q|20-F)(\/A)?$/;
const revenueTags=["RevenueFromContractWithCustomerExcludingAssessedTax","Revenues","SalesRevenueNet"] as const;
const ms=(day:string|undefined)=>day&&/^\d{4}-\d{2}-\d{2}$/.test(day)?Date.parse(day+"T00:00:00Z"):NaN;
const days=(row:SecObservation)=>(ms(row.end)-ms(row.start))/dayMs+1;
const near=(a:number,b:number,tolerance:number)=>Math.abs(a-b)<=tolerance*dayMs;

/** Latest filing for each reported period of one tag, in USD, from periodic reports. */
function reported(facts:SecCompanyFactsPayload,tag:string,duration:boolean):SecObservation[]{
 const raw=facts.facts?.["us-gaap"]?.[tag]?.units?.USD;
 if(!Array.isArray(raw))return [];
 const byPeriod=new Map<string,SecObservation>();
 for(const row of raw){
  if(!periodicForms.test(row.form??"")||!Number.isFinite(row.val)||!Number.isFinite(ms(row.end))||(row.start!==undefined)!==duration)continue;
  if(duration&&!Number.isFinite(ms(row.start)))continue;
  const key=(row.start??"")+"|"+row.end,seen=byPeriod.get(key);
  if(!seen||(row.filed??"")>(seen.filed??""))byPeriod.set(key,row);
 }
 return [...byPeriod.values()];
}

/** Twelve months ending at the latest reported period on or before `asOf`. */
export function twelveMonths(rows:readonly SecObservation[],asOf=Infinity):{value:number;end:string;start:string}|null{
 const annual=rows.filter(r=>days(r)>=350&&days(r)<=385&&ms(r.end)<=asOf).sort((a,b)=>ms(b.end)-ms(a.end))[0];
 if(!annual)return null;
 const fiscalStart=ms(annual.end)+dayMs;
 const later=rows.filter(r=>near(ms(r.start),fiscalStart,7)&&days(r)>=80&&days(r)<=290&&ms(r.end)<=asOf).sort((a,b)=>ms(b.end)-ms(a.end))[0];
 if(!later)return {value:annual.val,end:annual.end,start:annual.start!};
 // The same year-to-date length a year earlier, starting where the full year started.
 const before=rows.find(r=>near(ms(r.start),ms(annual.start),7)&&near(ms(r.end),ms(later.end)-365*dayMs,10)&&Math.abs(days(r)-days(later))<=7);
 if(!before)return {value:annual.val,end:annual.end,start:annual.start!};
 const value=annual.val+later.val-before.val;
 return Number.isFinite(value)?{value,end:later.end,start:new Date(ms(later.end)-364*dayMs).toISOString().slice(0,10)}:null;
}

/** The same twelve-month window for another tag: it must end on the same date, or the figure is not comparable. */
function sameWindow(facts:SecCompanyFactsPayload,tag:string,end:string){
 const t=twelveMonths(reported(facts,tag,true),ms(end));
 return t&&t.end===end?t.value:null;
}

function latestSales(facts:SecCompanyFactsPayload){
 let best:{tag:string;rows:SecObservation[];value:number;end:string}|null=null;
 for(const tag of revenueTags){
  const rows=reported(facts,tag,true),t=twelveMonths(rows);
  if(t&&t.value>=0&&(!best||ms(t.end)>ms(best.end)))best={tag,rows,value:t.value,end:t.end};
 }
 return best;
}

/** Average yearly growth from the same sales tag, over the longest span up to three years with positive starting sales. */
function salesGrowth(sales:NonNullable<ReturnType<typeof latestSales>>){
 for(let years=3;years>=1;years--){
  const target=ms(sales.end)-years*365*dayMs;
  const base=twelveMonths(sales.rows,target+10*dayMs);
  if(!base||!near(ms(base.end),target,10)||base.value<=0)continue;
  const percent=years===1?(sales.value-base.value)/base.value*100:((sales.value/base.value)**(1/years)-1)*100;
  if(Number.isFinite(percent))return {percent,years,from:base.value,to:sales.value};
 }
 return null;
}

function netProfit(facts:SecCompanyFactsPayload,end:string){
 const net=sameWindow(facts,"NetIncomeLoss",end);
 if(net!==null)return net;
 const consolidated=sameWindow(facts,"ProfitLoss",end);
 if(consolidated===null)return null;
 const minorityRows=reported(facts,"NetIncomeLossAttributableToNoncontrollingInterest",true);
 if(!minorityRows.length)return consolidated;
 const minority=sameWindow(facts,"NetIncomeLossAttributableToNoncontrollingInterest",end);
 return minority===null?null:consolidated-minority;
}

function latestBalance(facts:SecCompanyFactsPayload){
 const assetsRows=reported(facts,"Assets",false);
 const date=assetsRows.map(r=>r.end).sort().at(-1);
 if(!date)return null;
 const at=(tag:string)=>reported(facts,tag,false).find(r=>r.end===date)?.val??null;
 const assets=at("Assets"),liabilities=at("Liabilities"),current=at("AssetsCurrent"),currentLiabilities=at("LiabilitiesCurrent");
 if(assets===null||liabilities===null||current===null||currentLiabilities===null||assets<=0||liabilities<0||current<0||currentLiabilities<=0)return null;
 const cashDebt=cashToDebtScore(at("CashAndCashEquivalentsAtCarryingValue"),reportedDebt({longTermDebt:at("LongTermDebt"),
  longTermDebtNoncurrent:at("LongTermDebtNoncurrent"),longTermDebtCurrent:at("LongTermDebtCurrent"),shortTermBorrowings:at("ShortTermBorrowings")}));
 return {date,liabilitiesToAssets:liabilities/assets,currentRatio:current/currentLiabilities,...(cashDebt!==null?{cashDebt}:{})};
}

export function latestTwelveMonths(facts:SecCompanyFactsPayload,submissions:SecSubmissionPayload,cik:string,symbol:string,now:number):LatestTwelveMonths|null{
 if(!/^\d{10}$/.test(cik)||normalizeCik(facts.cik)!==cik||normalizeCik(submissions.cik)!==cik||
  !Array.isArray(submissions.tickers)||!submissions.tickers.includes(symbol))return null;
 const sales=latestSales(facts);
 // Older than about 15 months is not "latest": leave the company to the full-year figures.
 if(!sales||now-ms(sales.end)>460*dayMs||ms(sales.end)>now)return null;
 const sic=typeof submissions.sic==="string"?submissions.sic:null,financial=financialSic(sic);
 const profit=netProfit(facts,sales.end),cash=sameWindow(facts,"NetCashProvidedByUsedInOperatingActivities",sales.end);
 const capex=sameWindow(facts,"PaymentsToAcquirePropertyPlantAndEquipment",sales.end)??sameWindow(facts,"PaymentsToAcquireProductiveAssets",sales.end);
 const margin=(v:number|null)=>v!==null&&sales.value>0?v/sales.value*100:null;
 const balance=sic!==null&&/^\d{4}$/.test(sic)&&!financial?latestBalance(facts):null;
 const recent=submissions.filings?.recent,i=(recent?.form??[]).findIndex(form=>periodicForms.test(form));
 const accession=i>=0?recent?.accessionNumber?.[i]:undefined;
 return {end:sales.end,growth:salesGrowth(sales),netMargin:margin(profit),
  fcfMargin:cash!==null&&capex!==null?margin(cash-capex):null,balance,financial,
  sourceUrl:accession?"https://www.sec.gov/Archives/edgar/data/"+String(Number(cik))+"/"+accession.replaceAll("-","")+"/":"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK="+cik};
}

const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const num=(v:unknown)=>typeof v==="number"&&Number.isFinite(v);
const day=(v:unknown)=>typeof v==="string"&&Number.isFinite(ms(v));
export function isLatestTwelveMonths(v:unknown):v is LatestTwelveMonths{
 if(!isRecord(v)||!day(v.end)||typeof v.financial!=="boolean"||typeof v.sourceUrl!=="string"||!v.sourceUrl.startsWith("https://www.sec.gov/"))return false;
 if(!(v.netMargin===null||num(v.netMargin))||!(v.fcfMargin===null||num(v.fcfMargin)))return false;
 const g=v.growth,b=v.balance;
 if(!(g===null||isRecord(g)&&num(g.percent)&&Number.isInteger(g.years)&&(g.years as number)>=1&&(g.years as number)<=3&&
  (g.from===undefined||num(g.from))&&(g.to===undefined||num(g.to))))return false;
 return b===null||isRecord(b)&&day(b.date)&&num(b.liabilitiesToAssets)&&num(b.currentRatio)&&(b.cashDebt===undefined||num(b.cashDebt));
}
