import { researchPriority, snapshotWindowMs } from "./workspace-evidence";
import type { CompanyResearch, StudioSnapshot } from "./types";

export const companyTabs = [
  ["overview","Company overview"],["financials","Financials"],["filings","Filings"],
  ["news","News"],["technicals","Technicals"],["valuation","Valuation"],["analysts","Analyst insights"],["risks","Risk & evidence"],
] as const;
export type CompanyTab=typeof companyTabs[number][0];
export function companyTabFromHash(hash:string):CompanyTab{
  const name=hash.replace(/^#/,"");
  if(name==="performance"||name==="company-overview")return "overview";
  if(name==="dilution"||name==="evidence")return "risks";
  if(name==="catalysts"||name==="official-source")return "filings";
  const tab=companyTabs.find(([key])=>key===name);
  return tab?.[0]??"overview";
}
export function companyResearchSummary(company:CompanyResearch|undefined,snapshot:StudioSnapshot|null,now:number){
  const priority=researchPriority(company,snapshot,now);
  const underReview=company?.status==="under-review";
  const fresh=(value:string|null|undefined)=>{
    const timestamp=Date.parse(value??"");
    return Number.isFinite(timestamp)&&timestamp<=now&&now-timestamp<=snapshotWindowMs;
  };
  const newsChecked=snapshot?.news.status==="ok"&&fresh(snapshot.news.retrievedAt)&&fresh(snapshot.generatedAt);
  return {
    priority,
    status:underReview?"Under review":priority!==null?"Evidence assessed":"Evidence incomplete",
    financialHealth:company?.fundamentals.financialHealth??"Unassessed",
    valuation:company?.fundamentals.valuation??"Unassessed",
    developments:underReview?"Under review":newsChecked?"Feed checked":"Check needed",
  };
}
/** The full analysis cannot revive an expired score from the snapshot. */
export function safeCompanyForDetails(company:CompanyResearch|undefined,snapshot:StudioSnapshot|null,now:number):CompanyResearch|null{
  if(!company)return null;
  if(company.status==="under-review")return {...company,score:null};
  if(researchPriority(company,snapshot,now)!==null)return company;
  return {...company,status:"insufficient",score:null};
}
