import {healthScore,netMarginScore,profitabilityScore,reportedGrowthScore,type CompanyAxis,type SnowflakeEvidence} from "./portfolio-snowflake";
import {getSecLatestTwelveMonths} from "./sec/service";
import type {LatestTwelveMonths} from "./sec/latest-twelve-months";
import {collectBoundedEvidence} from "./studio/fundamental-batch";

/**
 * Replace a holding's Growth, Profitability and Health with its latest twelve months of SEC figures where those can be
 * worked out from reported totals. Value stays on the full-year frames, because it compares each holding with peers and
 * those peers' latest twelve months are not available in bulk. A holding whose twelve months are not ready (looked up in the
 * background and saved for the week) or not reported keeps its full-year scores, and the card says which period each used.
 */
export async function loadSnowflakeTwelveMonths(evidence:SnowflakeEvidence,load:(cik:string,symbol:string)=>Promise<LatestTwelveMonths|null>=getSecLatestTwelveMonths):Promise<Map<string,LatestTwelveMonths|null>>{
 const priority=new Map((evidence.annualPriority??[]).map((symbol,i)=>[symbol,i]));
 const seen=new Set<string>();
 const symbols=Object.entries(evidence.issuers)
  .sort(([a],[b])=>(priority.get(a)??Infinity)-(priority.get(b)??Infinity)||a.localeCompare(b))
  .flatMap(([symbol,row])=>!/^\d{10}$/.test(row.issuer)||seen.has(row.issuer)?[]:(seen.add(row.issuer),[symbol]));
 if(!symbols.length)return new Map();
 return collectBoundedEvidence(symbols,3,5_000,async symbol=>{
  try{return await load(evidence.issuers[symbol].issuer,symbol);}catch{return null;}
 });
}

/** Apply loaded twelve-month figures, for the issuer each was looked up for. */
export function applySnowflakeTwelveMonths(evidence:SnowflakeEvidence,results:ReadonlyMap<string,LatestTwelveMonths|null>):SnowflakeEvidence{
 const issuers={...evidence.issuers},reasons={...evidence.reasons},twelveMonths:NonNullable<SnowflakeEvidence["twelveMonths"]>={},scoreInputs={...evidence.scoreInputs};
 const growthFilings={...evidence.growthFilings},profitabilityFilings={...evidence.profitabilityFilings},healthFilings={...evidence.healthFilings};
 for(const [symbol,t] of results){
  if(!t||!Object.hasOwn(issuers,symbol))continue;
  const scores:Partial<Record<CompanyAxis,number>>={};
  const growth=reportedGrowthScore(t.growth?.percent);
  if(growth!==null)scores.growth=growth;
  const profit=t.financial?netMarginScore(t.netMargin):profitabilityScore(t.netMargin,t.fcfMargin);
  if(profit!==null)scores.profitability=profit;
  const health=t.balance?healthScore(t.balance.liabilitiesToAssets,t.balance.currentRatio,t.balance.cashDebt??null):null;
  if(health!==null)scores.health=health;
  const axes=Object.keys(scores) as CompanyAxis[];
  if(!axes.length)continue;
  issuers[symbol]={...issuers[symbol],...scores};
  if(reasons[symbol]){
   const rest={...reasons[symbol]};
   for(const axis of axes)delete rest[axis];
   if(Object.keys(rest).length)reasons[symbol]=rest;else delete reasons[symbol];
  }
  if(scores.growth!==undefined)delete growthFilings[symbol];
  if(scores.profitability!==undefined)delete profitabilityFilings[symbol];
  if(scores.health!==undefined)delete healthFilings[symbol];
  const inputs={...scoreInputs[symbol]};
  if(scores.growth!==undefined&&t.growth)inputs.growth={...t.growth,end:t.end};
  if(scores.profitability!==undefined&&t.netMargin!==null)inputs.profitability={netMargin:t.netMargin,...(t.fcfMargin!==null&&!t.financial?{fcfMargin:t.fcfMargin}:{}),end:t.end};
  if(scores.health!==undefined&&t.balance)inputs.health={liabilitiesToAssets:t.balance.liabilitiesToAssets,currentRatio:t.balance.currentRatio,
   ...(t.balance.cashDebt!==undefined?{cashDebt:t.balance.cashDebt}:{}),date:t.balance.date};
  scoreInputs[symbol]=inputs;
  twelveMonths[symbol]={end:t.end,axes,sourceUrl:t.sourceUrl,
   ...(scores.growth!==undefined&&t.growth?{growthYears:t.growth.years}:{}),
   ...(scores.health!==undefined&&t.balance?{balanceDate:t.balance.date,cashDebt:t.balance.cashDebt!==undefined}:{})};
 }
 if(!Object.keys(twelveMonths).length)return evidence;
 const keep=<T,>(record:Record<string,T>)=>Object.keys(record).length?record:undefined;
 return {...evidence,issuers,reasons,twelveMonths,scoreInputs,growthFilings:keep(growthFilings),profitabilityFilings:keep(profitabilityFilings),healthFilings:keep(healthFilings)};
}
