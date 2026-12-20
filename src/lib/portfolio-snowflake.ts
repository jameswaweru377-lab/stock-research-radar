import type {Holding} from "./personal-holdings";
import {exactHoldingTicker} from "./portfolio-delayed";

export const companyAxes=["value","growth","profitability","health"] as const;
export type CompanyAxis=typeof companyAxes[number];
export type IssuerEvidence={issuer:string} & Record<CompanyAxis,number|null>;
export type SnowflakeEvidence={session:string;generatedAt:string;source:string;fiscalYear:string|null;balanceSheet:string|null;fundamentalsFetchedAt:string|null;issuers:Record<string,IssuerEvidence>};
export type SnowflakeFacts={annual:boolean;balance:boolean;pe:number|null;peerPes:readonly number[];revenueGrowth:number|null;netMargin:number|null;fcfMargin:number|null;liabilitiesToAssets:number|null;currentRatio:number|null;sic:string|null};

const finite=(n:number|null|undefined):n is number=>typeof n==="number"&&Number.isFinite(n);
const clamp=(n:number)=>Math.max(0,Math.min(100,n));
const validPe=(n:number|null):n is number=>finite(n)&&n>=1;

export function issuerSnowflake(f:SnowflakeFacts):Record<CompanyAxis,number|null>{
 const peers=f.peerPes.filter(validPe);
 const pe=f.pe;
 const comparableBalance=f.sic!==null&&/^\d{4}$/.test(f.sic)&&!(Number(f.sic)>=6000&&Number(f.sic)<=6799);
 return {
  value:f.annual&&validPe(pe)&&peers.length>=3?100*peers.reduce((s,p)=>s+(p>pe?1:p===pe?.5:0),0)/peers.length:null,
  growth:f.annual&&finite(f.revenueGrowth)?clamp(50+2*f.revenueGrowth):null,
  profitability:f.annual&&finite(f.netMargin)&&finite(f.fcfMargin)?(clamp(50+2*f.netMargin)+clamp(50+2*f.fcfMargin))/2:null,
  health:f.balance&&comparableBalance&&finite(f.liabilitiesToAssets)&&f.liabilitiesToAssets>=0&&finite(f.currentRatio)&&f.currentRatio>=0
    ?(clamp(100-125*f.liabilitiesToAssets)+clamp(50*f.currentRatio))/2:null,
 };
}

export const minSnowflakeCoverage=.6;
type AxisReading={score:number|null;coverage:number;largest:{label:string;weight:number;score:number}[]};
export function portfolioSnowflake(rows:readonly Holding[],evidence:Readonly<Record<string,IssuerEvidence>>){
 const valued=rows.flatMap(row=>row.valueCents!==null&&row.valueCents>0?[{row,cents:row.valueCents}]:[]);
 const total=valued.reduce((s,r)=>s+r.cents,0);
 const groups=new Map<string,{labels:Set<string>;cents:number;scored:Record<CompanyAxis,{cents:number;weighted:number}>}>();
 for(const {row,cents} of valued){
  const symbol=exactHoldingTicker(row.label), issuer=symbol&&Object.hasOwn(evidence,symbol)?evidence[symbol]:undefined;
  if(!issuer)continue;
  const group=groups.get(issuer.issuer)??{labels:new Set<string>(),cents:0,scored:{value:{cents:0,weighted:0},growth:{cents:0,weighted:0},profitability:{cents:0,weighted:0},health:{cents:0,weighted:0}}};
  group.labels.add(row.label);group.cents+=cents;groups.set(issuer.issuer,group);
  for(const axis of companyAxes){
   const s=issuer[axis];if(!finite(s)||s<0||s>100)continue;
   group.scored[axis].cents+=cents;group.scored[axis].weighted+=cents*s;
  }
 }
 const companies=[...groups.values()];
 const axis=(name:CompanyAxis):AxisReading=>{
  const covered=companies.reduce((s,x)=>s+x.scored[name].cents,0);
  const coverage=total>0?covered/total:0;
  if(coverage<minSnowflakeCoverage||!covered)return {score:null,coverage,largest:[]};
  return {coverage,score:companies.reduce((s,x)=>s+x.scored[name].weighted,0)/covered,
   largest:companies.filter(x=>x.scored[name].cents>0).map(x=>({label:[...x.labels].sort().join(" / "),weight:x.scored[name].cents/total,score:x.scored[name].weighted/x.scored[name].cents}))
    .sort((a,b)=>b.weight-a.weight||a.label.localeCompare(b.label)).slice(0,3)};
 };
 const identified=companies.reduce((s,x)=>s+x.cents,0);
 const coverage=total>0?identified/total:0;
 const diversification:AxisReading={coverage,score:coverage>=minSnowflakeCoverage&&identified>0?clamp(100*(1-companies.reduce((s,x)=>s+(x.cents/identified)**2,0))):null,
  largest:coverage>=minSnowflakeCoverage&&identified>0?companies.map(x=>({label:[...x.labels].sort().join(" / "),weight:x.cents/total,score:100*x.cents/identified})).sort((a,b)=>b.weight-a.weight||a.label.localeCompare(b.label)).slice(0,3):[]};
 return {axes:{value:axis("value"),growth:axis("growth"),profitability:axis("profitability"),health:axis("health"),diversification},missingValues:rows.filter(r=>r.valueCents===null).length};
}
