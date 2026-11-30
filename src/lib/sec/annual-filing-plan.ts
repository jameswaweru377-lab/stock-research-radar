import {isAllowedSecResearchUrl} from "./filing-access";
export type AnnualFilingPlan={cik:string;form:"10-K"|"20-F";filed:string;reportDate:string;accession:string;url:string};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const validDate=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function planAnnualFiling(payload:unknown,cik:string,now=new Date()):AnnualFilingPlan|null{
 if(!/^\d{10}$/.test(cik)||Number(cik)<=0||!Number.isFinite(+now)||!obj(payload)||!/^\d{1,10}$/.test(String(payload.cik))||String(payload.cik).padStart(10,"0")!==cik||!obj(payload.filings)||!obj(payload.filings.recent))return null;
 const r=payload.filings.recent;const columns=[r.form,r.filingDate,r.reportDate,r.accessionNumber,r.primaryDocument];
 if(!columns.every(Array.isArray))return null;
 const [forms,filings,periods,accessions,documents]=columns as unknown[][];
 if(columns.some(c=>(c as unknown[]).length!==forms.length)||forms.length>3000||r.acceptanceDateTime!==undefined&&(!Array.isArray(r.acceptanceDateTime)||r.acceptanceDateTime.length!==forms.length))return null;
 const cutoff=now.toISOString().slice(0,10);const seen=new Map<string,AnnualFilingPlan>();const conflicts=new Set<string>();
 for(let i=0;i<forms.length;i++){
  const form=forms[i],filed=filings[i],reportDate=periods[i],accession=accessions[i],document=documents[i];
  if(form!=="10-K"&&form!=="20-F")continue;
  if(!validDate(filed)||!validDate(reportDate)||filed>cutoff||reportDate>filed||typeof accession!=="string"||!/^\d{10}-\d{2}-\d{6}$/.test(accession)||typeof document!=="string")continue;
  const accepted=Array.isArray(r.acceptanceDateTime)?r.acceptanceDateTime[i]:null;
  if(accepted!==null&&accepted!==undefined&&accepted!==""&&(typeof accepted!=="string"||!Number.isFinite(Date.parse(accepted))||Date.parse(accepted)>+now))continue;
  const url=`https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replaceAll("-","")}/${document}`;
  if(!/\.html?$/i.test(document)||!isAllowedSecResearchUrl(url))continue;
  const plan:AnnualFilingPlan={cik,form,filed,reportDate,accession,url};
  if(seen.has(accession)&&JSON.stringify(seen.get(accession))!==JSON.stringify(plan))conflicts.add(accession);
  else seen.set(accession,plan);
 }
 return [...seen.values()].filter(p=>!conflicts.has(p.accession)).sort((a,b)=>b.filed.localeCompare(a.filed)||b.reportDate.localeCompare(a.reportDate)||b.accession.localeCompare(a.accession))[0]??null;
}
