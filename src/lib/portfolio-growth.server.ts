import {reportedGrowthScore,type SnowflakeEvidence} from "./portfolio-snowflake";
import {getSecAnnualFilingGrowth} from "./sec/service";
import type {AnnualFilingGrowth} from "./sec/annual-growth";
import {collectBoundedEvidence} from "./studio/fundamental-batch";

type LoadGrowth=(cik:string,symbol:string)=>Promise<AnnualFilingGrowth|null>;
const maxCompanies=4;
const eligibleReason=(reason:string|undefined)=>reason==="sales-missing"||reason==="prior-sales-missing";

/** Adds only verified annual sales growth. This never sends or consumes holdings weights. */
export async function enrichSnowflakeGrowth(evidence:SnowflakeEvidence,symbols:readonly string[],load:LoadGrowth=getSecAnnualFilingGrowth):Promise<SnowflakeEvidence>{
 const candidates=new Map<string,string>(),seen=new Set<string>();
 for(const symbol of [...new Set(symbols)]){
  if(candidates.size>=maxCompanies)break;
  if(!Object.hasOwn(evidence.issuers,symbol)||!evidence.reasons||!Object.hasOwn(evidence.reasons,symbol))continue;
  const {issuer,growth}=evidence.issuers[symbol];
  if(growth!==null||!/^\d{10}$/.test(issuer)||issuer==="0000000000"||seen.has(issuer)||!eligibleReason(evidence.reasons[symbol]?.growth))continue;
  candidates.set(symbol,issuer);seen.add(issuer);
 }
 if(!candidates.size)return evidence;
 const values=await collectBoundedEvidence([...candidates.keys()],2,4_500,symbol=>load(candidates.get(symbol)!,symbol));
 const issuers={...evidence.issuers},growthFilings={...evidence.growthFilings};
 let changed=false;
 for(const [symbol,filing] of values){
  const score=reportedGrowthScore(filing?.changePercent);
  if(!filing||score===null)continue;
  issuers[symbol]={...issuers[symbol],growth:score};growthFilings[symbol]=filing;changed=true;
 }
 return changed?{...evidence,issuers,growthFilings}:evidence;
}
