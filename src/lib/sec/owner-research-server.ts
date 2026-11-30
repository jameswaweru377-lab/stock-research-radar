import {getSecDiscoveryCatalog} from "./discovery-catalog";
import {fetchSecResearchDocument,secContentConfigured} from "./filing-access";
import {planAnnualFiling} from "./annual-filing-plan";
import {parseSecFilingContent} from "./filing-content";
import {planInsiderFilings,normalizeInsiderFiling} from "./insider-filing";
import {normalizeHistoricalManifest,normalizeOlderFilings,normalizeHistoricalStatements} from "./historical-research";
import {validSecResearchGroup,type OwnerSecResearchEvidence,type SecResearchGroup} from "./owner-research-types";
const dataOrigin="https://data.sec.gov";
export const validSecResearchSymbol=(symbol:unknown):symbol is string=>typeof symbol==="string"&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol);
export const validArchivePart=(part:unknown):part is string=>typeof part==="string"&&/^CIK\d{10}-submissions-\d{3}\.json$/.test(part);
type Deps={enabled?:()=>boolean;catalog?:typeof getSecDiscoveryCatalog;document?:typeof fetchSecResearchDocument;clock?:()=>Date};
const unavailable=(symbol:string,group:SecResearchGroup,reason:string,status:"unavailable"|"disabled"="unavailable"):OwnerSecResearchEvidence=>({symbol,group,status,reason});
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
/** Each explicit lookup uses one verified catalog association, at most one submissions
 * lookup and two filing document requests. The shared gate is mandatory per request. */
export function createOwnerSecResearchLoader({enabled=secContentConfigured,catalog=getSecDiscoveryCatalog,document=fetchSecResearchDocument,clock=()=>new Date()}:Deps={}){
 const cache=new Map<string,{until:number,promise:Promise<OwnerSecResearchEvidence>}>();
 const pendingSubmissions=new Map<string,{until:number,promise:Promise<unknown>}>();
 async function readJson(url:string):Promise<unknown>{return JSON.parse(await document(url));}
 async function submissions(cik:string){
  const now=+clock(),prior=pendingSubmissions.get(cik);if(prior&&prior.until>now)return prior.promise;
  if(pendingSubmissions.size>=2)pendingSubmissions.delete(pendingSubmissions.keys().next().value!);
  const promise=readJson(`${dataOrigin}/submissions/CIK${cik}.json`);const entry={until:now+600_000,promise};pendingSubmissions.set(cik,entry);
  void promise.catch(()=>{if(pendingSubmissions.get(cik)===entry)pendingSubmissions.delete(cik);});return promise;
 }
 async function lookup(symbol:string,group:SecResearchGroup,part?:string):Promise<OwnerSecResearchEvidence>{
  try{
   const result=await catalog();if(result.status!=="ok")return unavailable(symbol,group,"The SEC listing catalog is unavailable.");
   const issuer=result.catalog.records.find(row=>row.symbol===symbol);
   if(!issuer||!/^\d{10}$/.test(issuer.cik)||Number(issuer.cik)<=0)return unavailable(symbol,group,"SEC listing association is unavailable.");
   const cik=issuer.cik;
   if(group==="statements"){
    const raw=await readJson(`${dataOrigin}/api/xbrl/companyfacts/CIK${cik}.json`);
    const statements=normalizeHistoricalStatements(raw,cik,clock());return {symbol,group,...{status:statements.status,reason:statements.reason,statements}};
   }
   const raw=await submissions(cik);
   if(!object(raw)||!/^\d{1,10}$/.test(String(raw.cik))||String(raw.cik).padStart(10,"0")!==cik||!Array.isArray(raw.tickers)||!raw.tickers.includes(symbol))return unavailable(symbol,group,"SEC submissions did not confirm the requested listing identity.");
   const now=clock();
   if(group==="annual"){
    const plan=planAnnualFiling(raw,cik,now);if(!plan)return unavailable(symbol,group,"No validated unamended 10-K or 20-F report is available.");
    const html=await document(plan.url);const annual=parseSecFilingContent(html,plan,clock().toISOString());
    return {symbol,group,status:annual.status,reason:annual.reason,annual};
   }
   if(group==="insiders"){
    const plan=planInsiderFilings(raw,cik,now,2);
    if(!plan.plans.length)return unavailable(symbol,group,plan.reason);
    const filings=[];
    for(const filing of plan.plans){try{const xml=await document(filing.url);const completed=clock();filings.push(normalizeInsiderFiling(xml,filing,completed.toISOString(),completed));}catch{break;}}
    const status=filings.some(f=>f.status==="ok"||f.status==="partial")?filings.every(f=>f.status==="ok")&&filings.length===plan.plans.length&&plan.status==="ok"?"ok":"partial":"unavailable";
    return {symbol,group,status,reason:`Two recent filing XML documents at most. ${plan.reason}${filings.length<plan.plans.length?" One or more document requests failed; no retry was made.":""}`,filings};
   }
   const manifest=normalizeHistoricalManifest(raw,cik,now);
   if(group==="manifest")return {symbol,group,status:manifest.status,reason:manifest.reason,manifest};
   const file=manifest.files.find(f=>f.name===part);
   if(!file||manifest.status==="unavailable")return unavailable(symbol,group,"Requested archive part was not in the verified issuer manifest.");
   const older=await readJson(dataOrigin+file.path);const archive=normalizeOlderFilings(older,file,cik,clock());
   return {symbol,group,status:archive.status,reason:archive.reason,archive};
  }catch{return unavailable(symbol,group,"SEC evidence could not be retrieved or validated. No automatic retry was made.");}
 }
 return async function load(symbol:string,group:SecResearchGroup,part?:string):Promise<OwnerSecResearchEvidence>{
  if(!enabled()){cache.clear();pendingSubmissions.clear();return unavailable(symbol,group,"Private SEC evidence requires an authorized owner, monitored SEC contact and the shared SEC request gate.","disabled");}
  if(!validSecResearchSymbol(symbol)||!validSecResearchGroup(group)||(group==="archive"?!validArchivePart(part):part!==undefined))return unavailable(symbol,group,"Invalid research lookup.");
  const stamp=+clock(),key=[symbol,group,part??""].join(":");
  for(const [id,value] of cache)if(stamp>=value.until)cache.delete(id);
  let entry=cache.get(key);if(!entry){
   // At most 12 normalized evidence records per warm instance; no persisted raw documents.
   if(cache.size>=12)cache.delete(cache.keys().next().value!);
   const promise=lookup(symbol,group,part);entry={until:stamp+600_000,promise};cache.set(key,entry);
   const captured=entry;void promise.then(value=>{if(cache.get(key)===captured&&value.status==="unavailable")captured.until=stamp+60_000;});
  }
  const value=await entry.promise;return enabled()?value:unavailable(symbol,group,"Private SEC evidence is disabled.","disabled");
 };
}
export const ownerSecResearch=createOwnerSecResearchLoader();
