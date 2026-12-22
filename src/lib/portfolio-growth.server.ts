import {healthScore,profitabilityScore,reportedGrowthScore,type SnowflakeEvidence,type SnowflakeReason} from "./portfolio-snowflake";
import {getSecAnnualFilingEvidence} from "./sec/service";
import type {AnnualFilingGrowth,AnnualFilingHealth,AnnualFilingProfitability} from "./sec/annual-growth";
import {collectBoundedEvidence} from "./studio/fundamental-batch";

type FilingEvidence={growth:AnnualFilingGrowth|null;profitability:AnnualFilingProfitability|null;health?:AnnualFilingHealth|null};
type LoadEvidence=(cik:string,symbol:string)=>Promise<FilingEvidence|null>;
const maxPerMeasure=4;
const missingGrowth=(reason:SnowflakeReason|undefined)=>reason==="sales-missing"||reason==="prior-sales-missing";
const missingProfit=(reason:SnowflakeReason|undefined)=>reason==="sales-missing"||reason==="profit-missing"||reason==="cash-flow-missing";
// Only a missing balance-sheet figure in a comparable industry. Banks, insurers and unverified industries stay withheld.
// A filer missing from the calendar-year frames entirely (often a 20-F or IFRS filer) can still have a usable annual balance sheet;
// the filing reader itself withholds financial and unverified industries.
const missingHealth=(reason:SnowflakeReason|undefined)=>reason==="balance-missing"||reason==="liquidity-missing"||reason==="fact-row-missing";
// Saved results make repeat checks cheap; holdings with no usable filing still use a slot, so health gets a little more room.
const maxHealth=6;

/** Use one bounded SEC batch, and never send or consume portfolio weights. */
export async function enrichSnowflakeAnnual(evidence:SnowflakeEvidence,symbols:readonly string[],load:LoadEvidence=getSecAnnualFilingEvidence):Promise<SnowflakeEvidence>{
 const growth=new Map<string,string>(),profitability=new Map<string,string>(),health=new Map<string,string>();
 const seenGrowth=new Set<string>(),seenProfit=new Set<string>(),seenHealth=new Set<string>();
 for(const symbol of new Set(symbols)){
  if(!Object.hasOwn(evidence.issuers,symbol)||!evidence.reasons||!Object.hasOwn(evidence.reasons,symbol))continue;
  const row=evidence.issuers[symbol],reason=evidence.reasons[symbol];
  if(!/^\d{10}$/.test(row.issuer)||row.issuer==="0000000000")continue;
  if(row.growth===null&&growth.size<maxPerMeasure&&!seenGrowth.has(row.issuer)&&missingGrowth(reason.growth)){
   growth.set(symbol,row.issuer);seenGrowth.add(row.issuer);
  }
 }
 const allowed=new Set(symbols);
 for(const symbol of new Set([...(evidence.annualPriority??[]),...symbols])){
  if(!allowed.has(symbol)||!Object.hasOwn(evidence.issuers,symbol)||!evidence.reasons||!Object.hasOwn(evidence.reasons,symbol))continue;
  const row=evidence.issuers[symbol],reason=evidence.reasons[symbol];
  if(!/^\d{10}$/.test(row.issuer)||row.issuer==="0000000000")continue;
  if(row.profitability===null&&profitability.size<maxPerMeasure&&!seenProfit.has(row.issuer)&&missingProfit(reason.profitability)){
   profitability.set(symbol,row.issuer);seenProfit.add(row.issuer);
  }
  if(row.health===null&&health.size<maxHealth&&!seenHealth.has(row.issuer)&&missingHealth(reason.health)){
   health.set(symbol,row.issuer);seenHealth.add(row.issuer);
  }
 }
 const candidates=[...new Set([...profitability.keys(),...growth.keys(),...health.keys()])];
 if(!candidates.length)return evidence;
 // Run already-selected issuers that can fill both measures first.
 candidates.sort((a,b)=>Number(growth.has(b)&&profitability.has(b))-Number(growth.has(a)&&profitability.has(a)));
 const values=await collectBoundedEvidence(candidates,3,5_000,symbol=>load((growth.get(symbol)??profitability.get(symbol)??health.get(symbol))!,symbol));
 const issuers={...evidence.issuers},growthFilings={...evidence.growthFilings},profitabilityFilings={...evidence.profitabilityFilings},healthFilings={...evidence.healthFilings},scoreInputs={...evidence.scoreInputs};
 let changed=false;
 for(const [symbol,result] of values){
  const g=result?.growth,p=result?.profitability,growthScore=reportedGrowthScore(g?.changePercent),profit=profitabilityScore(p?.netMargin,p?.fcfMargin);
  let row=issuers[symbol];
  if(growth.has(symbol)&&g&&growthScore!==null){row={...row,growth:growthScore};growthFilings[symbol]=g;changed=true;
   scoreInputs[symbol]={...scoreInputs[symbol],growth:{percent:g.changePercent,years:g.years,end:g.latestEnd}};}
  if(profitability.has(symbol)&&p&&profit!==null){row={...row,profitability:profit};profitabilityFilings[symbol]=p;changed=true;
   scoreInputs[symbol]={...scoreInputs[symbol],profitability:{netMargin:p.netMargin,fcfMargin:p.fcfMargin,end:p.latestEnd}};}
  const h=result?.health,balance=healthScore(h?.liabilitiesToAssets,h?.currentRatio,h?.cashDebt);
  if(health.has(symbol)&&h&&balance!==null){row={...row,health:balance};healthFilings[symbol]=h;changed=true;
   scoreInputs[symbol]={...scoreInputs[symbol],health:{liabilitiesToAssets:h.liabilitiesToAssets,currentRatio:h.currentRatio,...(h.cashDebt!==undefined?{cashDebt:h.cashDebt}:{}),date:h.balanceDate}};}
  issuers[symbol]=row;
 }
 return changed?{...evidence,issuers,scoreInputs,growthFilings,profitabilityFilings,...(Object.keys(healthFilings).length?{healthFilings}:{})}:evidence;
}
