import {normalizeCik} from "./normalize";
import type {SecCompanyFactsPayload,SecObservation,SecSubmissionPayload} from "./types";

const dayMs=86_400_000;
const tags=["RevenueFromContractWithCustomerExcludingAssessedTax","Revenues","SalesRevenueNet"] as const;
const annualForms=new Set(["10-K","10-K/A"]);
const dateMs=(day:string|undefined)=>{
 if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day))return NaN;
 const at=Date.parse(day+"T00:00:00Z");
 return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===day?at:NaN;
};
export type AnnualFilingGrowth={changePercent:number;latestEnd:string;priorEnd:string;filed:string;sourceUrl:string;longYear:boolean};

function annualDays(row:SecObservation){return (dateMs(row.end)-dateMs(row.start))/dayMs+1;}
function uniquePeriod(rows:SecObservation[]):SecObservation|null{
 const [first]=rows;
 return first&&rows.every(row=>row.start===first.start&&row.end===first.end&&row.val===first.val)?first:null;
}

/** Same US-GAAP sales tag, USD, same verified annual SEC filing, exact adjacent periods. */
export function annualFilingGrowth(facts:SecCompanyFactsPayload,submissions:SecSubmissionPayload,cik:string,symbol:string,now:number):AnnualFilingGrowth|null{
 if(!/^\d{10}$/.test(cik)||cik==="0000000000"||normalizeCik(facts.cik)!==cik||normalizeCik(submissions.cik)!==cik||
  !Array.isArray(submissions.tickers)||!submissions.tickers.includes(symbol))return null;
 const recent=submissions.filings?.recent;
 const reports=(recent?.accessionNumber??[]).flatMap((accession,i)=>{
  const form=recent?.form?.[i]??"",accepted=recent?.acceptanceDateTime?.[i]??"",at=Date.parse(accepted);
  const filed=recent?.filingDate?.[i]??"",end=recent?.reportDate?.[i]??"",doc=recent?.primaryDocument?.[i]??"";
  const age=(now-dateMs(end))/dayMs;
  return annualForms.has(form)&&/^\d{10}-\d{2}-\d{6}$/.test(accession)&&/^[a-z0-9][a-z0-9_.-]*\.html?$/i.test(doc)&&
   /Z$/.test(accepted)&&Number.isFinite(at)&&at<=now&&dateMs(filed)<=now&&dateMs(filed)>=dateMs(end)&&age>=0&&age<=500
   ?[{accession,form,at,filed,end,doc}]:[];
 }).sort((a,b)=>b.end.localeCompare(a.end)||b.at-a.at);
 const latestEnd=reports[0]?.end;
 for(const report of reports){
  if(report.end!==latestEnd)break;
  for(const tag of tags){
   const raw=facts.facts?.["us-gaap"]?.[tag]?.units?.USD;
   if(!Array.isArray(raw))continue;
   const annual=raw.filter(row=>row.accn===report.accession&&row.form===report.form&&row.filed===report.filed&&Number.isFinite(row.val)&&row.val>=0&&annualDays(row)>=350&&annualDays(row)<=385);
   const latest=uniquePeriod(annual.filter(row=>row.end===report.end));
   if(!latest)continue;
   const prior=uniquePeriod(annual.filter(row=>dateMs(latest.start)-dateMs(row.end)===dayMs));
   if(!prior||prior.val<=0)continue;
   const changePercent=(latest.val-prior.val)/prior.val*100;
   if(!Number.isFinite(changePercent))continue;
   return {changePercent,latestEnd:latest.end,priorEnd:prior.end,filed:report.filed,
    sourceUrl:"https://www.sec.gov/Archives/edgar/data/"+String(Number(cik))+"/"+report.accession.replaceAll("-","")+"/"+report.doc,
    longYear:annualDays(latest)>367||annualDays(prior)>367};
  }
 }
 return null;
}
