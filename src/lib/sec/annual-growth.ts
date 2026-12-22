import {cashToDebtScore,reportedDebt} from "../portfolio-snowflake";
import {normalizeCik} from "./normalize";
import type {SecCompanyFactsPayload,SecObservation,SecSubmissionPayload} from "./types";

const dayMs=86_400_000;
const tags=["RevenueFromContractWithCustomerExcludingAssessedTax","Revenues","SalesRevenueNet"] as const;
const annualForms=new Set(["10-K","10-K/A"]);
// Balance-sheet ratios are unit-free, so a foreign private issuer's annual report (20-F) can supply them too.
// Value keeps 10-K only: a 20-F price is often per depositary share, not per ordinary share.
const balanceForms=new Set([...annualForms,"20-F","20-F/A"]);
const dateMs=(day:string|undefined)=>{
 if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day))return NaN;
 const at=Date.parse(day+"T00:00:00Z");
 return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===day?at:NaN;
};
/** changePercent: average yearly (compound) change over `years` adjacent fiscal years, up to three; priorEnd is the start year's end. */
export type AnnualFilingGrowth={changePercent:number;years:number;latestEnd:string;priorEnd:string;filed:string;sourceUrl:string;longYear:boolean};

function annualDays(row:SecObservation){return (dateMs(row.end)-dateMs(row.start))/dayMs+1;}
function uniquePeriod(rows:SecObservation[]):SecObservation|null{
 const [first]=rows;
 return first&&rows.every(row=>row.start===first.start&&row.end===first.end&&row.val===first.val)?first:null;
}

function verifiedAnnualReports(facts:SecCompanyFactsPayload,submissions:SecSubmissionPayload,cik:string,symbol:string,now:number,forms:ReadonlySet<string>=annualForms){
 if(!/^\d{10}$/.test(cik)||cik==="0000000000"||normalizeCik(facts.cik)!==cik||normalizeCik(submissions.cik)!==cik||
  !Array.isArray(submissions.tickers)||!submissions.tickers.includes(symbol))return [];
 const recent=submissions.filings?.recent;
 return (recent?.accessionNumber??[]).flatMap((accession,i)=>{
  const form=recent?.form?.[i]??"",accepted=recent?.acceptanceDateTime?.[i]??"",at=Date.parse(accepted);
  const filed=recent?.filingDate?.[i]??"",end=recent?.reportDate?.[i]??"",doc=recent?.primaryDocument?.[i]??"";
  const age=(now-dateMs(end))/dayMs;
  return forms.has(form)&&/^\d{10}-\d{2}-\d{6}$/.test(accession)&&/^[a-z0-9][a-z0-9_.-]*\.html?$/i.test(doc)&&
   /Z$/.test(accepted)&&Number.isFinite(at)&&at<=now&&dateMs(filed)<=now&&dateMs(filed)>=dateMs(end)&&age>=0&&age<=500
   ?[{accession,form,at,filed,end,doc}]:[];
 }).sort((a,b)=>b.end.localeCompare(a.end)||b.at-a.at);
}

/** Same US-GAAP sales tag, USD, same verified annual SEC filing, exact adjacent periods: up to three years back in that filing. */
export function annualFilingGrowth(facts:SecCompanyFactsPayload,submissions:SecSubmissionPayload,cik:string,symbol:string,now:number):AnnualFilingGrowth|null{
 const reports=verifiedAnnualReports(facts,submissions,cik,symbol,now);
 const latestEnd=reports[0]?.end;
 for(const report of reports){
  if(report.end!==latestEnd)break;
  for(const tag of tags){
   const raw=facts.facts?.["us-gaap"]?.[tag]?.units?.USD;
   if(!Array.isArray(raw))continue;
   const annual=raw.filter(row=>row.accn===report.accession&&row.form===report.form&&row.filed===report.filed&&Number.isFinite(row.val)&&row.val>=0&&annualDays(row)>=350&&annualDays(row)<=385);
   const latest=uniquePeriod(annual.filter(row=>row.end===report.end));
   if(!latest)continue;
   const chain=[latest];
   while(chain.length<4){
    const next=uniquePeriod(annual.filter(row=>dateMs(chain.at(-1)!.start)-dateMs(row.end)===dayMs));
    if(!next)break;
    chain.push(next);
   }
   // The longest span whose start year has positive sales.
   let years=chain.length-1;
   while(years>0&&chain[years].val<=0)years--;
   if(!years)continue;
   const prior=chain[years];
   const changePercent=years===1?(latest.val-prior.val)/prior.val*100:((latest.val/prior.val)**(1/years)-1)*100;
   if(!Number.isFinite(changePercent))continue;
   return {changePercent,years,latestEnd:latest.end,priorEnd:prior.end,filed:report.filed,
    sourceUrl:"https://www.sec.gov/Archives/edgar/data/"+String(Number(cik))+"/"+report.accession.replaceAll("-","")+"/"+report.doc,
    longYear:chain.slice(0,years+1).some(row=>annualDays(row)>367)};
  }
 }
 return null;
}

export type AnnualFilingValue={eps:number;latestEnd:string;filed:string;sourceUrl:string;splitHints:{date:string;ratio:number}[]};

/** Reported diluted USD EPS, from the exact accepted annual accession. */
export function annualFilingValue(facts:SecCompanyFactsPayload,submissions:SecSubmissionPayload,cik:string,symbol:string,cutoff:number):AnnualFilingValue|null{
 // Do not map issuer-wide earnings per share to an ambiguous listed instrument.
 if(!Array.isArray(submissions.tickers)||submissions.tickers.length!==1)return null;
 const reports=verifiedAnnualReports(facts,submissions,cik,symbol,cutoff);
 const gaap=facts.facts?.["us-gaap"];
 const raw=gaap?.EarningsPerShareDiluted?.units?.["USD/shares"];
 if(!Array.isArray(raw))return null;
 for(const report of reports){
  if(report.end!==reports[0]?.end)break;
  // Carry filing hints to the independent corporate-action check. Don't use tag values alone to adjust earnings.
  const splitTags=["StockSplitConversionRatio1","StockSplitConversionRatio"];
  const hints=splitTags.flatMap(tag=>Object.values(gaap?.[tag]?.units??{}).flatMap(rows=>Array.isArray(rows)?rows.filter(row=>
   dateMs(row.end)>dateMs(report.end)&&dateMs(row.end)<=cutoff&&Number.isFinite(row.val)&&row.val>0&&row.val!==1):[]));
  const splitHints=[...new Map(hints.map(row=>[row.end+":"+row.val,{date:row.end,ratio:row.val}])).values()];
  const selected=uniquePeriod(raw.filter(row=>row.accn===report.accession&&row.form===report.form&&row.filed===report.filed&&
   row.end===report.end&&annualDays(row)>=350&&annualDays(row)<=385));
  if(!selected)continue;
  if(!Number.isFinite(selected.val)||selected.val<=0)return null;
  return {eps:selected.val,latestEnd:report.end,filed:report.filed,splitHints,
   sourceUrl:"https://www.sec.gov/Archives/edgar/data/"+String(Number(cik))+"/"+report.accession.replaceAll("-","")+"/"+report.doc};
 }
 return null;
}

export type AnnualFilingProfitability={netMargin:number;fcfMargin:number;latestEnd:string;filed:string;sourceUrl:string;longYear:boolean;
 capexBasis:"property-and-equipment"|"productive-assets"};

/** Net income, or where a filer reports only consolidated profit, that profit less the minority share it must then report. */
function companyProfit(matching:(tag:string)=>SecObservation[]):SecObservation|null{
 const net=matching("NetIncomeLoss");
 if(net.length)return uniquePeriod(net);
 const consolidated=uniquePeriod(matching("ProfitLoss")),minorityRows=matching("NetIncomeLossAttributableToNoncontrollingInterest");
 const minority=minorityRows.length?uniquePeriod(minorityRows):null;
 if(!consolidated||(minorityRows.length&&!minority))return null;
 return {...consolidated,val:consolidated.val-(minority?.val??0)};
}

/** Same verified annual filing and exact USD duration for every input. */
export function annualFilingProfitability(facts:SecCompanyFactsPayload,submissions:SecSubmissionPayload,cik:string,symbol:string,now:number):AnnualFilingProfitability|null{
 const reports=verifiedAnnualReports(facts,submissions,cik,symbol,now);
 const latestEnd=reports[0]?.end;
 const gaap=facts.facts?.["us-gaap"];
 for(const report of reports){
  if(report.end!==latestEnd)break;
  const annual=(tag:string)=>{
   const raw=gaap?.[tag]?.units?.USD;
   return Array.isArray(raw)?raw.filter(row=>row.accn===report.accession&&row.form===report.form&&row.filed===report.filed&&row.end===report.end&&annualDays(row)>=350&&annualDays(row)<=385):[];
  };
  const sales=tags.map(tag=>uniquePeriod(annual(tag))).find(row=>row&&Number.isFinite(row.val)&&row.val>0);
  if(!sales)continue;
  const matching=(tag:string)=>annual(tag).filter(row=>row.start===sales.start);
  const profit=companyProfit(matching);
  const cash=uniquePeriod(matching("NetCashProvidedByUsedInOperatingActivities"));
  const property=matching("PaymentsToAcquirePropertyPlantAndEquipment");
  const capex=uniquePeriod(property.length?property:matching("PaymentsToAcquireProductiveAssets"));
  if(!profit||!cash||!capex||![profit.val,cash.val,capex.val].every(Number.isFinite)||capex.val<0)continue;
  const netMargin=profit.val/sales.val*100,fcfMargin=(cash.val-capex.val)/sales.val*100;
  if(!Number.isFinite(netMargin)||!Number.isFinite(fcfMargin))continue;
  return {netMargin,fcfMargin,latestEnd:report.end,filed:report.filed,longYear:annualDays(sales)>367,
   capexBasis:property.length?"property-and-equipment":"productive-assets",
   sourceUrl:"https://www.sec.gov/Archives/edgar/data/"+String(Number(cik))+"/"+report.accession.replaceAll("-","")+"/"+report.doc};
 }
 return null;
}

export type AnnualFilingHealth={liabilitiesToAssets:number;currentRatio:number;balanceDate:string;filed:string;sourceUrl:string;
 /** Set when total liabilities were not reported and come from total liabilities and equity less total equity. */
 liabilitiesDerived?:boolean;
 /** Cash-against-debt score from the same filing, when it reports cash and a long-term debt total (US GAAP only). */
 cashDebt?:number};

/** Balance-sheet totals at the latest verified annual filing's period end, all from that one accession and one currency.
 * US GAAP first, then IFRS for foreign filers. Banks, insurers and filers without a verified industry are withheld. */
export function annualFilingHealth(facts:SecCompanyFactsPayload,submissions:SecSubmissionPayload,cik:string,symbol:string,now:number):AnnualFilingHealth|null{
 const sic=typeof submissions.sic==="string"&&/^\d{4}$/.test(submissions.sic)?Number(submissions.sic):null;
 if(sic===null||(sic>=6000&&sic<=6799))return null;
 const reports=verifiedAnnualReports(facts,submissions,cik,symbol,now,balanceForms);
 const latestEnd=reports[0]?.end;
 for(const report of reports){
  if(report.end!==latestEnd)break;
  for(const [taxonomy,names] of [["us-gaap",{assets:"Assets",liabilities:"Liabilities",current:"AssetsCurrent",currentLiabilities:"LiabilitiesCurrent"}],
   ["ifrs-full",{assets:"Assets",liabilities:"Liabilities",current:"CurrentAssets",currentLiabilities:"CurrentLiabilities"}]] as const){
  const taxonomyFacts=facts.facts?.[taxonomy];
  const rows=(tag:string,unit:string)=>{
   const raw=taxonomyFacts?.[tag]?.units?.[unit];
   return Array.isArray(raw)?raw.filter(row=>row.accn===report.accession&&row.form===report.form&&row.filed===report.filed&&
    row.end===report.end&&row.start===undefined&&Number.isFinite(row.val)):[];
  };
  // Every figure must use the currency the total assets were filed in.
  const unit=Object.keys(taxonomyFacts?.[names.assets]?.units??{}).find(u=>rows(names.assets,u).length>0);
  if(!unit)continue;
  const at=(tag:string)=>uniquePeriod(rows(tag,unit));
  const assets=at(names.assets),reported=at(names.liabilities),currentAssets=at(names.current),currentLiabilities=at(names.currentLiabilities);
  // Some filers report no total-liabilities line. Then use the balance-sheet identity from the same filing: total liabilities
  // and equity less total equity. Only when that total matches total assets, equity includes any minority interest, and no
  // redeemable (temporary) equity sits between the two, so nothing is assumed. Missing totals are never set to zero.
  let liabilities=reported?.val??null,derived=false;
  if(!reported&&assets&&taxonomy==="us-gaap"){
   const total=at("LiabilitiesAndStockholdersEquity"),withMinority=at("StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest");
   const equity=withMinority??(at("MinorityInterest")?null:at("StockholdersEquity"));
   const temporary=["TemporaryEquityCarryingAmountAttributableToParent","TemporaryEquityCarryingAmountIncludingPortionAttributableToNoncontrollingInterest","RedeemableNoncontrollingInterestEquityCarryingAmount"].some(tag=>at(tag)!==null);
   if(total&&equity&&!temporary&&total.val===assets.val){liabilities=total.val-equity.val;derived=true;}
  }
  if(!assets||liabilities===null||!currentAssets||!currentLiabilities||assets.val<=0||liabilities<0||liabilities>assets.val&&derived||currentAssets.val<0||currentLiabilities.val<=0)continue;
  const value=(tag:string)=>at(tag)?.val??null;
  const cashDebt=taxonomy==="us-gaap"?cashToDebtScore(value("CashAndCashEquivalentsAtCarryingValue"),reportedDebt({longTermDebt:value("LongTermDebt"),
   longTermDebtNoncurrent:value("LongTermDebtNoncurrent"),longTermDebtCurrent:value("LongTermDebtCurrent"),shortTermBorrowings:value("ShortTermBorrowings")})):null;
  return {liabilitiesToAssets:liabilities/assets.val,currentRatio:currentAssets.val/currentLiabilities.val,balanceDate:report.end,filed:report.filed,...(derived?{liabilitiesDerived:true}:{}),
   ...(cashDebt!==null?{cashDebt}:{}),
   sourceUrl:"https://www.sec.gov/Archives/edgar/data/"+String(Number(cik))+"/"+report.accession.replaceAll("-","")+"/"+report.doc};
  }
 }
 return null;
}

// Shape checks for results saved between requests. A saved value is used only if it could have come from the functions above.
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const isDay=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(dateMs(v));
const isNum=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
const isSecSource=(v:unknown)=>typeof v==="string"&&v.length<=300&&v.startsWith("https://www.sec.gov/Archives/edgar/data/");

export function isAnnualFilingValue(v:unknown):v is AnnualFilingValue{
 return isRecord(v)&&isNum(v.eps)&&v.eps>0&&isDay(v.latestEnd)&&isDay(v.filed)&&isSecSource(v.sourceUrl)&&
  Array.isArray(v.splitHints)&&v.splitHints.length<=20&&v.splitHints.every(h=>isRecord(h)&&isDay(h.date)&&isNum(h.ratio)&&h.ratio>0);
}
function isAnnualFilingGrowth(v:unknown):v is AnnualFilingGrowth{
 return isRecord(v)&&isNum(v.changePercent)&&Number.isInteger(v.years)&&(v.years as number)>=1&&(v.years as number)<=3&&isDay(v.latestEnd)&&isDay(v.priorEnd)&&isDay(v.filed)&&isSecSource(v.sourceUrl)&&typeof v.longYear==="boolean";
}
function isAnnualFilingProfitability(v:unknown):v is AnnualFilingProfitability{
 return isRecord(v)&&isNum(v.netMargin)&&isNum(v.fcfMargin)&&isDay(v.latestEnd)&&isDay(v.filed)&&isSecSource(v.sourceUrl)&&
  typeof v.longYear==="boolean"&&(v.capexBasis==="property-and-equipment"||v.capexBasis==="productive-assets");
}
function isAnnualFilingHealth(v:unknown):v is AnnualFilingHealth{
 return isRecord(v)&&isNum(v.liabilitiesToAssets)&&v.liabilitiesToAssets>=0&&isNum(v.currentRatio)&&v.currentRatio>=0&&
  isDay(v.balanceDate)&&isDay(v.filed)&&isSecSource(v.sourceUrl)&&(v.liabilitiesDerived===undefined||v.liabilitiesDerived===true)&&
  (v.cashDebt===undefined||isNum(v.cashDebt)&&v.cashDebt>=0&&v.cashDebt<=100);
}
/** A result saved before health was added has no health key and is read again from SEC. */
export function isAnnualFilingEvidence(v:unknown):v is {growth:AnnualFilingGrowth|null;profitability:AnnualFilingProfitability|null;health:AnnualFilingHealth|null}{
 return isRecord(v)&&(v.growth===null||isAnnualFilingGrowth(v.growth))&&(v.profitability===null||isAnnualFilingProfitability(v.profitability))&&
  (v.health===null||isAnnualFilingHealth(v.health));
}
