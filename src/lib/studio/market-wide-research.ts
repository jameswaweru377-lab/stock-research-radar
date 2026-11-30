import {issuerWorkDue} from "./issuer-slot";
import type { SecListingAssociation } from "../sec/discovery-catalog";

/** One compact latest SEC screen per filer, rather than a full history of raw filings. */
export const ISSUER_SCREEN_BATCH = 100;
export const ISSUER_SCREEN_MAX_RECORDS = 30_000;
export const ISSUER_SCREEN_NOMINATION_DAYS = 90;
export type IssuerScreenStatus = "verified" | "incomplete" | "unsupported" | "unavailable";
export type IssuerScreenRecord = {
  cik:string; symbol:string; attemptedAt:string; status:IssuerScreenStatus;
  asOf:string|null; sic:string|null; financialScore:number|null; growthScore:number|null;
  revenueGrowth:number|null; profitGrowth:number|null; freeCashFlow:number|null; debtToAssets:number|null;
};
export type IssuerScreenCoverage = {issuers:number;attempted:number;verified:number;incomplete:number;unsupported:number;unavailable:number;pending:number;lastAttemptAt:string|null};
const DAY=86400000;
const validCik=(v:unknown):v is string=>typeof v==="string"&&/^\d{10}$/.test(v)&&v!=="0000000000";
const validSymbol=(v:unknown):v is string=>typeof v==="string"&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(v);
const finiteOrNull=(v:unknown)=>v===null||(typeof v==="number"&&Number.isFinite(v));
const scoreOrNull=(v:unknown)=>v===null||(typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100);
const validDay=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function validateIssuerScreenRecord(value:unknown,now=new Date()):IssuerScreenRecord|null{
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  const row=value as IssuerScreenRecord;
  if(!validCik(row.cik)||!validSymbol(row.symbol)||typeof row.attemptedAt!=="string"||
    !Number.isFinite(Date.parse(row.attemptedAt))||Date.parse(row.attemptedAt)>now.valueOf()||
    !["verified","incomplete","unsupported","unavailable"].includes(row.status)||
    !(row.asOf===null||(validDay(row.asOf)&&Date.parse(row.asOf)<=Date.parse(row.attemptedAt)))||
    !(row.sic===null||(typeof row.sic==="string"&&/^\d{4}$/.test(row.sic)))||
    !scoreOrNull(row.financialScore)||!scoreOrNull(row.growthScore)||
    ![row.revenueGrowth,row.profitGrowth,row.freeCashFlow,row.debtToAssets].every(finiteOrNull))return null;
  if(row.status==="verified"&&(!row.asOf||!row.sic||row.financialScore===null||row.growthScore===null))return null;
  if((row.status==="unsupported"||row.status==="unavailable")&&[row.asOf,row.sic,row.financialScore,row.growthScore,row.revenueGrowth,row.profitGrowth,row.freeCashFlow,row.debtToAssets].some(v=>v!==null))return null;
  const {cik,symbol,attemptedAt,status,asOf,sic,financialScore,growthScore,revenueGrowth,profitGrowth,freeCashFlow,debtToAssets}=row;
  return {cik,symbol,attemptedAt,status,asOf,sic,financialScore,growthScore,revenueGrowth,profitGrowth,freeCashFlow,debtToAssets};
}
function representatives(catalog:readonly SecListingAssociation[]){
  const map=new Map<string,SecListingAssociation>();
  for(const row of catalog){
    if(!validCik(row.cik)||!validSymbol(row.symbol))continue;
    const old=map.get(row.cik);
    // Prefer a plain ticker for the SEC issuer lookup; share classes still have separate price observations.
    const order=(s:string)=>/[.-]/.test(s)?1:0;
    if(!old||order(row.symbol)<order(old.symbol)||order(row.symbol)===order(old.symbol)&&row.symbol.localeCompare(old.symbol)<0)map.set(row.cik,row);
  }
  return map;
}
function knownRecords(records:readonly IssuerScreenRecord[],now:Date){
  const map=new Map<string,IssuerScreenRecord>();
  for(const entry of records){const row=validateIssuerScreenRecord(entry,now);if(row&&(!map.has(row.cik)||Date.parse(row.attemptedAt)>Date.parse(map.get(row.cik)!.attemptedAt)))map.set(row.cik,row);}
  return map;
}
/** Fair scheduling: never-attempted first, then oldest attempt. An outage is retried on the next rotation,
 * not repeatedly at the expense of unvisited issuers. No price or watchlist filters apply. */
export function planIssuerScreen(catalog:readonly SecListingAssociation[],records:readonly IssuerScreenRecord[],now=new Date(),limit=ISSUER_SCREEN_BATCH,onlyDue=false){
 const known=knownRecords(records,now);
 const last=(cik:string)=>known.has(cik)?Date.parse(known.get(cik)!.attemptedAt):-Infinity;
 return [...representatives(catalog).values()].filter(row=>!onlyDue||!known.has(row.cik)||issuerWorkDue(known.get(row.cik)!.status,known.get(row.cik)!.attemptedAt,now)).sort((a,b)=>(last(a.cik)-last(b.cik))||a.cik.localeCompare(b.cik))
  .slice(0,Math.min(ISSUER_SCREEN_BATCH,Math.max(0,Math.floor(limit))));
}
export function summarizeIssuerScreen(catalog:readonly SecListingAssociation[],records:readonly IssuerScreenRecord[],now=new Date()):IssuerScreenCoverage{
 const issuers=representatives(catalog);
 const current=[...knownRecords(records,now).values()].filter(row=>issuers.has(row.cik));
 const count=(status:IssuerScreenStatus)=>current.filter(row=>row.status===status).length;
 return {issuers:issuers.size,attempted:current.length,verified:count("verified"),incomplete:count("incomplete"),unsupported:count("unsupported"),unavailable:count("unavailable"),pending:issuers.size-current.length,lastAttemptAt:current.map(row=>row.attemptedAt).sort().at(-1)??null};
}
/** Reuse the existing financial-health/growth component weights only to nominate
 * fresh research candidates. Never emit or revive an overall research score. */
export function financialScreenPriority(records:readonly IssuerScreenRecord[],now=new Date()):Map<string,number>{
 const out=new Map<string,number>();
 for(const row of knownRecords(records,now).values()){
  if(row.status!=="verified"||now.valueOf()-Date.parse(row.attemptedAt)>ISSUER_SCREEN_NOMINATION_DAYS*DAY)continue;
  out.set(row.cik,(30*row.financialScore!+25*row.growthScore!)/55);
 }
 return out;
}
