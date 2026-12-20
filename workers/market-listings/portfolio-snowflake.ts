import {heldBack} from "../../src/lib/market/sec-data-check";
import {pricedPerShare,screenFundamentals,type SecFundamentalsFile} from "../../src/lib/market/sec-fundamentals";
import type {SnapshotMeta,SnapshotSymbolRow} from "../../src/lib/market/listing-snapshot";
import {issuerSnowflake,type IssuerEvidence,type SnowflakeEvidence} from "../../src/lib/portfolio-snowflake";

const day=86_400_000;
const fresh=(at:number,now:number,maxDays:number)=>Number.isFinite(at)&&now-at>=0&&now-at<=day*maxDays;
const issuerId=(row:SnapshotSymbolRow)=>!row.etf&&pricedPerShare(row.name)&&/^\d{10}$/.test(row.cik??"")&&row.cik!=="0000000000"?row.cik!:null;

export function buildPortfolioEvidence(meta:SnapshotMeta,rows:SnapshotSymbolRow[],byIndustry:ReadonlyMap<string,SnapshotSymbolRow[]>,file:SecFundamentalsFile|null,now=Date.now()):SnowflakeEvidence{
 const current=file&&fresh(Date.parse(file.fetchedAt),now,21)?file:null;
 const annualPeriod=current?.fiscalYear.match(/^CY(\d{4})$/)?.[1], balancePeriod=current?.balanceSheet.match(/^CY(\d{4})Q4I$/)?.[1];
 const annual=!!annualPeriod&&fresh(Date.parse(annualPeriod+"-12-31"),now,500);
 const balance=!!balancePeriod&&fresh(Date.parse(balancePeriod+"-12-31"),now,500);
 const data=(row:SnapshotSymbolRow)=>{
  const f=current&&Object.hasOwn(current.byTicker,row.symbol)?current.byTicker[row.symbol]:null;
  // Never attach today’s issuer identifier to an older ticker-only fact row.
  return f&&issuerId(row)===f.cik&&!heldBack(current?.checks?.[row.symbol])?f:null;
 };
 const pe=(row:SnapshotSymbolRow)=>{
  const f=data(row);
  return f&&annual&&row.session?.date===meta.session?screenFundamentals(f,current!.fiscalYear,row.session.close,null,row.name)?.pe??null:null;
 };
 const issuers:Record<string,IssuerEvidence>={};
 for(const row of rows){
  const issuer=issuerId(row);
  if(!issuer)continue;
  const f=data(row),sic=row.industry?.sic??null;
  const s=f?screenFundamentals(f,current!.fiscalYear,null):null;
  const symbols=new Set([issuer]);
  const peerPes:number[]=[];
  if(f&&annual&&sic&&pe(row)!==null) for(const candidate of byIndustry.get(sic)??[]){
   const id=issuerId(candidate),multiple=pe(candidate);
   if(candidate.industry?.sic!==sic||id===null||symbols.has(id)||multiple===null)continue;
   symbols.add(id);peerPes.push(multiple);
  }
  const liabilities=f?.liabilities,assets=f?.assets;
  issuers[row.symbol]={issuer,...issuerSnowflake({annual,balance,pe:pe(row),peerPes,sic,
   revenueGrowth:s?.revenueGrowth??null,netMargin:s?.netMargin??null,fcfMargin:s?.fcfMargin??null,
   liabilitiesToAssets:typeof liabilities==="number"&&typeof assets==="number"&&assets>0?liabilities/assets:null,currentRatio:s?.currentRatio??null})};
 }
 return {session:meta.session,generatedAt:meta.generatedAt,source:"Radar cached listings and SEC EDGAR XBRL frames",fiscalYear:annual?current!.fiscalYear:null,balanceSheet:balance?current!.balanceSheet:null,fundamentalsFetchedAt:current?.fetchedAt??null,issuers};
}
