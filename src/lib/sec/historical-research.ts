/** On-demand, issuer-specific historical research from official EDGAR APIs.
 * Source: https://www.sec.gov/search-filings/edgar-application-programming-interfaces
 * Source: https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data
 * The manifest belongs to the issuer. Older parts are columnar filing arrays, not
 * independently identified entities. Only fetch an exact member of the verified
 * manifest from data.sec.gov, never a caller-supplied URL. No fetches occur here.
 */
import { extractFinancialFactHistory } from "./normalize";
import type { SecCompanyFactsPayload, SecFinancialFact, SecFiling } from "./types";

const maxManifestFiles=128;
const maxFilingRows=10_000;
const maxVisibleFilings=80;
const maxMetricRows=40;
const maxStatementRows=1600;
const maxNormalizationRowsPerMetric=200;
const archiveForms=new Set(["10-K","10-Q","8-K","20-F","40-F","6-K","DEF 14A","DEFA14A","S-1","S-3","F-1","F-3","10-12B","10-12G"]);
const source="SEC EDGAR Submissions" as const;
const statementSource="SEC EDGAR Company Facts" as const;
const isRecord=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
const canonicalCik=(value:unknown)=>typeof value==="string"||typeof value==="number"?(/^\d{1,10}$/.test(String(value))&&Number(value)>0?String(value).padStart(10,"0"):null):null;
function checkedDay(now:Date):string|null{return Number.isFinite(+now)?now.toISOString().slice(0,10):null;}
function date(value:unknown):value is string{
  return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
}
const accession=(value:unknown):value is string=>typeof value==="string"&&/^\d{10}-\d{2}-\d{6}$/.test(value)&&Number(value.slice(0,10))>0;
const safeDocument=(value:unknown):value is string=>typeof value==="string"&&value.length<=255&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]*\.(?:html?|txt|xml)$/i.test(value)&&!value.includes("..");
const baseEvidence=(cik:string,now:Date)=>({cik:canonicalCik(cik),checkedAt:checkedDay(now)?now.toISOString():null});
type EvidenceStatus="ok"|"partial"|"unavailable";
export type HistoricalArchiveFile={name:string;path:string;filingCount:number;filingFrom:string;filingTo:string};
export type HistoricalManifest={status:EvidenceStatus;source:typeof source;cik:string|null;checkedAt:string|null;reason:string;files:HistoricalArchiveFile[]};
export type OlderFilingsEvidence={status:EvidenceStatus;source:typeof source;cik:string|null;checkedAt:string|null;reason:string;file:HistoricalArchiveFile|null;records:SecFiling[];matchedCount:number};
export type HistoricalStatementsEvidence={status:EvidenceStatus;source:typeof statementSource;cik:string|null;checkedAt:string|null;reason:string;from:string|null;to:string|null;records:SecFinancialFact[];matchedCount:number};

function archiveFile(value:unknown,cik:string,cutoff:string):HistoricalArchiveFile|null{
  if(!isRecord(value)||typeof value.name!=="string"||!new RegExp(`^CIK${cik}-submissions-\\d{3}\\.json$`).test(value.name)||
      !Number.isSafeInteger(value.filingCount)||Number(value.filingCount)<=0||Number(value.filingCount)>maxFilingRows||
      !date(value.filingFrom)||!date(value.filingTo)||value.filingFrom>value.filingTo||value.filingTo>cutoff)return null;
  return {name:value.name,path:`/submissions/${value.name}`,filingCount:Number(value.filingCount),filingFrom:value.filingFrom,filingTo:value.filingTo};
}

/** Inspect the issuer's manifest. No links to unexpected filenames/domains escape. */
export function normalizeHistoricalManifest(submissions:unknown,cik:string,now=new Date()):HistoricalManifest{
  const base={...baseEvidence(cik,now),source};
  const unavailable=(reason:string):HistoricalManifest=>({...base,status:"unavailable",reason,files:[]});
  const cutoff=checkedDay(now);
  if(!base.cik||base.cik!==cik||!cutoff||!isRecord(submissions)||canonicalCik(submissions.cik)!==cik||!isRecord(submissions.filings)||!Array.isArray(submissions.filings.files))
    return unavailable("No verified older EDGAR submission manifest is available for this issuer.");
  const input=submissions.filings.files;
  const byName=new Map<string,HistoricalArchiveFile>();const conflicts=new Set<string>();
  let partial=input.length>maxManifestFiles;
  for(const entry of input.slice(0,maxManifestFiles)){
    const file=archiveFile(entry,cik,cutoff);
    if(!file){partial=true;continue;}
    const previous=byName.get(file.name);
    if(previous&&JSON.stringify(previous)!==JSON.stringify(file)){conflicts.add(file.name);partial=true;}
    else if(!previous)byName.set(file.name,file);
  }
  const files=[...byName.values()].filter(f=>!conflicts.has(f.name)).sort((a,b)=>b.filingTo.localeCompare(a.filingTo)||b.filingFrom.localeCompare(a.filingFrom)||a.name.localeCompare(b.name));
  return {...base,status:partial?"partial":"ok",files,reason:partial?"Some manifest entries were invalid, conflicting or outside the response cap; coverage is incomplete.":files.length?"Verified older SEC submission parts. Choose a date range to load one archive part; no bulk download.":"SEC returned no older submission parts in this manifest; this does not prove no earlier filings exist."};
}

/** The caller must associate this response with a file from the verified issuer manifest. */
export function normalizeOlderFilings(raw:unknown,file:HistoricalArchiveFile,cik:string,now=new Date()):OlderFilingsEvidence{
  const base={...baseEvidence(cik,now),source};const cutoff=checkedDay(now);
  const validated=base.cik===cik&&cutoff?archiveFile(file,cik,cutoff):null;
  const loadFile=validated&&validated.path===file.path?validated:null;
  const unavailable=(reason:string):OlderFilingsEvidence=>({...base,status:"unavailable",reason,file:loadFile,records:[],matchedCount:0});
  if(!loadFile||!cutoff||!isRecord(raw)||("cik" in raw&&canonicalCik(raw.cik)!==cik))return unavailable("No verified archived filing data for this issuer and manifest selection.");
  const columns=[raw.form,raw.accessionNumber,raw.filingDate,raw.primaryDocument];
  if(!columns.every(Array.isArray))return unavailable("SEC older-file response is missing required filing columns.");
  const [forms,accessions,dates,documents]=columns as unknown[][];
  const count=forms.length;
  if(count>maxFilingRows||columns.some(c=>(c as unknown[]).length!==count))return unavailable("SEC older-file columns are inconsistent or outside bounded size.");
  let partial=count!==loadFile.filingCount;
  const optional=(value:unknown)=>{if(value===undefined)return null;if(!Array.isArray(value)||value.length!==count){partial=true;return null;}return value as unknown[];};
  const reports=optional(raw.reportDate),descriptions=optional(raw.primaryDocDescription),accepted=optional(raw.acceptanceDateTime);
  const seen=new Map<string,SecFiling>(),conflicts=new Set<string>();
  for(let index=0;index<count;index++){
    const form=forms[index];
    if(typeof form!=="string"||form.length>25){partial=true;continue;}
    if(!archiveForms.has(form.replace(/\/A$/,"")))continue;
    const acc=accessions[index],filed=dates[index],document=documents[index],report=reports?.[index],description=descriptions?.[index],acceptance=accepted?.[index];
    if(!accession(acc)||!date(filed)||filed<loadFile.filingFrom||filed>loadFile.filingTo||filed>cutoff||!safeDocument(document)){
      partial=true;continue;
    }
    if(accepted&&acceptance!==""&&!(typeof acceptance==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(acceptance)&&date(acceptance.slice(0,10))&&Date.parse(acceptance)<=+now)){
      partial=true;continue;
    }
    const reportDate=date(report)&&report<=filed?report:null;
    if(report!==undefined&&report!==""&&!reportDate)partial=true;
    const row:SecFiling={form,accession:acc,filed,reportDate,
      description:typeof description==="string"&&description.length<=300&&!/[\u0000-\u001f\u007f]/.test(description)&&description.trim()?description.trim():null,
      url:`https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${acc.replaceAll("-","")}/${document}`};
    const prior=seen.get(acc);
    if(prior&&JSON.stringify(prior)!==JSON.stringify(row)){conflicts.add(acc);partial=true;}
    else if(!prior)seen.set(acc,row);
  }
  const all=[...seen.values()].filter(r=>!conflicts.has(r.accession)).sort((a,b)=>b.filed.localeCompare(a.filed)||b.accession.localeCompare(a.accession));
  if(all.length>maxVisibleFilings)partial=true;
  const reason=`Selected archive part only. ${all.length} validated annual, quarterly, current, proxy or registration-report links; at most ${maxVisibleFilings} displayed. Amendments are separate filings.${partial?" Some records were invalid, conflicting, missing or truncated.":""} Other forms may exist.`;
  return {...base,status:partial?"partial":"ok",reason,file:loadFile,records:all.slice(0,maxVisibleFilings),matchedCount:all.length};
}

function yearsBefore(to:string,years:number){
  const year=Number(to.slice(0,4))-years;const candidate=String(year).padStart(4,"0")+to.slice(4);
  return date(candidate)?candidate:String(year).padStart(4,"0")+"-02-28";
}
const distinctComponent=new Set(["debt","debtCurrent","debtNoncurrent","shortTermBorrowings","sharesOutstanding"]);
/** Bounded observations by reporting period, retaining native units, dates, and
 * accession provenance. Latest valid amended/restated value per compatible
 * period is shown, not what a market participant knew on an earlier date.
 */
export function normalizeHistoricalStatements(raw:unknown,cik:string,now=new Date()):HistoricalStatementsEvidence{
  const to=checkedDay(now);const from=to?yearsBefore(to,5):null;
  const base={...baseEvidence(cik,now),source:statementSource,from,to};
  const unavailable=(reason:string):HistoricalStatementsEvidence=>({...base,status:"unavailable",reason,records:[],matchedCount:0});
  if(!base.cik||base.cik!==cik||!to||!from||!isRecord(raw)||canonicalCik(raw.cik)!==cik||!isRecord(raw.facts))
    return unavailable("No verified SEC Company Facts history for this issuer.");
  // The existing normalization allowlists the accounting concepts and native units.
  // Limit the accepted top-level taxonomy shapes before passing provider data to it.
  const taxonomies:Record<string,unknown>={};
  for(const name of ["us-gaap","ifrs-full","dei"])if(Object.hasOwn(raw.facts,name)){
    const taxonomy=raw.facts[name];if(!isRecord(taxonomy))return unavailable("SEC financial history contains an invalid taxonomy.");
    taxonomies[name]=taxonomy;
  }
  let history:Record<string,SecFinancialFact[]>;
  try{
    history=extractFinancialFactHistory({cik:Number(cik),entityName:typeof raw.entityName==="string"?raw.entityName:"",facts:taxonomies as SecCompanyFactsPayload["facts"]},maxNormalizationRowsPerMetric,now);
  }catch{return unavailable("SEC financial history could not be safely normalized.");}
  let partial=false,matchedCount=0;
  const sets:SecFinancialFact[][]=[];
  for(const rows of Object.values(history)){
    if(rows.length>=maxNormalizationRowsPerMetric)partial=true;
    const unique=new Map<string,SecFinancialFact>();const conflicts=new Set<string>();
    for(const original of rows){
      if(original.end<from||original.end>to)continue;
      if(!accession(original.accession)||!Number.isFinite(original.value)||Math.abs(original.value)>1e19){partial=true;continue;}
      // Per-component tags (e.g. debt families) are not assumed interchangeable.
      const key=[original.metric,original.taxonomy,original.unit,original.start??"instant",original.end,distinctComponent.has(original.metric)?original.tag:""].join("|");
      const observation={...original,
        fiscalPeriod:typeof original.fiscalPeriod==="string"&&/^(?:FY|Q[1-4]|H[12])$/.test(original.fiscalPeriod)?original.fiscalPeriod:null,
        fiscalYear:typeof original.fiscalYear==="number"&&original.fiscalYear>=1900&&original.fiscalYear<=Number(to.slice(0,4))+1?original.fiscalYear:null,
        frame:typeof original.frame==="string"&&/^[A-Za-z0-9_-]{1,30}$/.test(original.frame)?original.frame:null};
      const previous=unique.get(key);
      if(!previous||observation.filed>previous.filed){unique.set(key,observation);conflicts.delete(key);}
      else if(observation.filed===previous.filed&&observation.value!==previous.value){conflicts.add(key);partial=true;}
    }
    const validated=[...unique.entries()].filter(([key])=>!conflicts.has(key)).map(([,row])=>row)
      .sort((a,b)=>b.end.localeCompare(a.end)||b.filed.localeCompare(a.filed)||a.unit.localeCompare(b.unit)||a.tag.localeCompare(b.tag));
    matchedCount+=validated.length;
    if(validated.length>maxMetricRows)partial=true;
    if(validated.length)sets.push(validated.slice(0,maxMetricRows));
  }
  // Round robin preserves breadth rather than exhausting the cap on the first few metrics.
  const records:SecFinancialFact[]=[];
  for(let index=0;index<maxMetricRows;index++){
    for(const rows of sets)if(rows[index]&&records.length<maxStatementRows)records.push(rows[index]);
  }
  if(sets.reduce((sum,rows)=>sum+rows.length,0)>maxStatementRows)partial=true;
  if(!records.length)return unavailable("No validated, accession-linked standardized accounting observations in the five-year reporting-end window.");
  return {...base,status:partial?"partial":"ok",matchedCount,records,reason:`Reported periods ending in the past five years; native currencies, units, duration or balance-sheet date, and filing provenance are retained. Latest validated restatements; not point-in-time historical prices or original-only financials. At most ${maxMetricRows} observations per metric and ${maxStatementRows} overall.${partial?" Some observations could not be sourced or exceeded the cap.":""} Only available standardized concepts are shown; figures are not converted or aggregated.`};
}
