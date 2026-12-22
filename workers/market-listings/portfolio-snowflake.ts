import {heldBack} from "../../src/lib/market/sec-data-check";
import {pricedPerShare,screenFundamentals,type SecFundamentalsFile} from "../../src/lib/market/sec-fundamentals";
import type {SnapshotMeta,SnapshotSymbolRow} from "../../src/lib/market/listing-snapshot";
import {averageSalesGrowth,cashToDebtScore,cheaperPeers,companyAxes,financialSic,minValuePeers,type ScoreInputs,reportedDebt,issuerSnowflake,maxValueFilingPeers,relativeMultipleScore,type IssuerEvidence,type SnowflakeEvidence,type SnowflakeReason,type ValueBasis} from "../../src/lib/portfolio-snowflake";

const day=86_400_000;
const fresh=(at:number,now:number,maxDays:number)=>Number.isFinite(at)&&now-at>=0&&now-at<=day*maxDays;
const issuerId=(row:SnapshotSymbolRow)=>!row.etf&&pricedPerShare(row.name)&&/^\d{10}$/.test(row.cik??"")&&row.cik!=="0000000000"?row.cik!:null;
const positive=(n:number|null|undefined)=>typeof n==="number"&&Number.isFinite(n)&&n>0;

/** Every listing in the industry group (first three SIC digits), most traded first, for industries too small on their own. */
export function broaderIndustries(byIndustry:ReadonlyMap<string,readonly SnapshotSymbolRow[]>){
 const out=new Map<string,SnapshotSymbolRow[]>();
 for(const [code,group] of byIndustry){
  if(!/^\d{4}$/.test(code))continue;
  const list=out.get(code.slice(0,3))??[];
  list.push(...group.filter(row=>row.industry?.sic===code));
  out.set(code.slice(0,3),list);
 }
 const turnover=(row:SnapshotSymbolRow)=>row.session&&Number.isFinite(row.session.close*row.session.volume)?row.session.close*row.session.volume:0;
 for(const list of out.values())list.sort((a,b)=>turnover(b)-turnover(a)||a.symbol.localeCompare(b.symbol));
 return out;
}

export function buildPortfolioEvidence(meta:SnapshotMeta,rows:SnapshotSymbolRow[],byIndustry:ReadonlyMap<string,SnapshotSymbolRow[]>,file:SecFundamentalsFile|null,now=Date.now(),
 byGroup:ReadonlyMap<string,readonly SnapshotSymbolRow[]>=broaderIndustries(byIndustry)):SnowflakeEvidence{
 const current=file&&fresh(Date.parse(file.fetchedAt),now,21)?file:null;
 const annualPeriod=current?.fiscalYear.match(/^CY(\d{4})$/)?.[1], balancePeriod=current?.balanceSheet.match(/^CY(\d{4})Q4I$/)?.[1];
 const annual=!!annualPeriod&&fresh(Date.parse(annualPeriod+"-12-31"),now,500);
 const balance=!!balancePeriod&&fresh(Date.parse(balancePeriod+"-12-31"),now,500);
 const factRow=(symbol:string)=>current&&Object.hasOwn(current.byTicker,symbol)?current.byTicker[symbol]:null;
 const data=(row:SnapshotSymbolRow)=>{
  const f=factRow(row.symbol);
  // Never attach today's issuer identifier to an older ticker-only fact row.
  return f&&issuerId(row)===f.cik&&!heldBack(current?.checks?.[row.symbol])?f:null;
 };
 const pe=(row:SnapshotSymbolRow)=>{
  const f=data(row);
  return f&&annual&&row.session?.date===meta.session?screenFundamentals(f,current!.fiscalYear,row.session.close,null,row.name)?.pe??null:null;
 };
 // Price to sales, or to book value, on the same completed close and the same filer checks as P/E.
 const multiple=(row:SnapshotSymbolRow,basis:ValueBasis)=>{
  const f=data(row);
  if(!f||!annual||row.session?.date!==meta.session||!positive(row.session.close))return null;
  const cap=screenFundamentals(f,current!.fiscalYear,row.session.close,null,row.name)?.marketCap??null;
  if(!positive(cap))return null;
  if(basis==="sales")return positive(f.revenue)?cap!/f.revenue!:null;
  return balance&&positive(f.equity)?cap!/f.equity!:null;
 };
 const valueAlternatives:NonNullable<SnowflakeEvidence["valueAlternatives"]>={};
 const valueCandidates:NonNullable<SnowflakeEvidence["valueCandidates"]>={};
 const scoreInputs:Record<string,ScoreInputs>={};
 const growthYears:Record<string,number>={},valuePeers:Record<string,number>={},healthCashDebt:Record<string,boolean>={},valueWiderIndustry:Record<string,boolean>={};
 const eligibleClose=(row:SnapshotSymbolRow,allowMissingFrame=false)=>{
  const issuer=issuerId(row),f=data(row);
  if(!issuer||!current||heldBack(current.checks?.[row.symbol])||row.session?.date!==meta.session||!positive(row.session.close))return null;
  // A missing peer frame is not negative evidence: the app independently verifies
  // the peer's exact ticker, issuer, annual filing and share basis before scoring.
  if(f?.otherClass||(!f&&(!allowMissingFrame||factRow(row.symbol))))return null;
  return {symbol:row.symbol,issuer,close:row.session.close};
 };
 /** Positive multiples of other issuers among the 32 most traded listings in the same industry, or its wider group. */
 const peerMultiples=(issuer:string,sic:string,measure:(row:SnapshotSymbolRow)=>number|null,wider:boolean)=>{
  const list=wider?byGroup.get(sic.slice(0,3))??[]:byIndustry.get(sic)??[];
  const seen=new Set([issuer]),out:number[]=[];
  for(const candidate of list.slice(0,32)){
   const id=issuerId(candidate),code=candidate.industry?.sic;
   if(!code||(wider?!/^\d{4}$/.test(code)||code.slice(0,3)!==sic.slice(0,3):code!==sic)||id===null||seen.has(id))continue;
   const m=measure(candidate);
   if(m===null)continue;
   seen.add(id);out.push(m);
  }
  return out;
 };
 const issuers:Record<string,IssuerEvidence>={};
 const reasons:NonNullable<SnowflakeEvidence["reasons"]>={};
 for(const row of rows){
  const issuer=issuerId(row);
  if(!issuer){
   const reason:SnowflakeReason=row.etf?"fund":!pricedPerShare(row.name)?"share-class-unsupported":"issuer-unverified";
   reasons[row.symbol]={value:reason,growth:reason,profitability:reason,health:reason,diversification:reason};
   continue;
  }
  const f=data(row),sic=row.industry?.sic??null;
  const s=f?screenFundamentals(f,current!.fiscalYear,null):null;
  const focalPe=pe(row);
  let broad=false;
  let peerPes=f&&annual&&sic&&focalPe!==null?peerMultiples(issuer,sic,pe,false):[];
  // A narrow industry with too few priced companies is compared with its wider industry group instead.
  if(f&&annual&&sic&&focalPe!==null&&peerPes.length<minValuePeers){
   const wider=peerMultiples(issuer,sic,pe,true);
   if(wider.length>=minValuePeers){peerPes=wider;broad=true;}
  }
  const liabilities=f?.liabilities,assets=f?.assets;
  const revenues=f?f.years?.revenue??[f.revenue,f.revenuePrior]:[];
  const growth=f?averageSalesGrowth(revenues):null;
  const facts={annual,balance,pe:focalPe,peerPes,sic,
   revenueGrowth:growth?.percent??null,netMargin:s?.netMargin??null,fcfMargin:s?.fcfMargin??null,
   cashDebt:balance&&f?cashToDebtScore(f.cash,reportedDebt(f)):null,
   liabilitiesToAssets:typeof liabilities==="number"&&typeof assets==="number"&&assets>0?liabilities/assets:null,currentRatio:s?.currentRatio??null};
  const scores=issuerSnowflake(facts);
  issuers[row.symbol]={issuer,...scores};
  if(scores.growth!==null&&growth)growthYears[row.symbol]=growth.years;
  if(scores.value!==null){valuePeers[row.symbol]=peerPes.length;if(broad)valueWiderIndustry[row.symbol]=true;}
  const inputs:ScoreInputs={};
  if(scores.growth!==null&&growth){
   const from=revenues[growth.years],to=revenues[0];
   inputs.growth={percent:growth.percent,years:growth.years,...(typeof from==="number"&&typeof to==="number"?{from,to}:{})};
  }
  if(scores.profitability!==null&&facts.netMargin!==null)inputs.profitability={netMargin:facts.netMargin,...(facts.fcfMargin!==null&&!financialSic(sic)?{fcfMargin:facts.fcfMargin}:{})};
  if(scores.health!==null&&facts.liabilitiesToAssets!==null&&facts.currentRatio!==null)
   inputs.health={liabilitiesToAssets:facts.liabilitiesToAssets,currentRatio:facts.currentRatio,...(facts.cashDebt!==null?{cashDebt:facts.cashDebt}:{})};
  if(scores.value!==null&&focalPe!==null){
   const usable=peerPes.filter(p=>p>=1);
   inputs.value={basis:"earnings",moreExpensiveThan:cheaperPeers(focalPe,usable),peers:usable.length,...(broad?{wider:true}:{})};
  }
  if(Object.keys(inputs).length)scoreInputs[row.symbol]=inputs;
  if(scores.health!==null)healthCashDebt[row.symbol]=facts.cashDebt!==null;
  const cached=factRow(row.symbol);
  const recordReason:SnowflakeReason|null=!file?"cache-missing":!current?"cache-stale":!cached?"fact-row-missing":
   !cached.cik?"cache-issuer-missing":cached.cik!==issuer?"issuer-mismatch":heldBack(current.checks?.[row.symbol])?"fact-quality-hold":null;
  const missing:NonNullable<SnowflakeEvidence["reasons"]>[string]={};
  for(const axis of companyAxes){
   if(scores[axis]!==null)continue;
   if(recordReason){missing[axis]=recordReason;continue;}
   if(axis!=="health"&&!annual){missing[axis]="annual-stale";continue;}
   if(axis==="value"){
    missing.value=row.session?.date!==meta.session||!positive(row.session.close)?"close-missing":
     f?.otherClass||!positive(f?.dilutedShares)?"shares-incompatible":
     !positive(f?.netIncome)?"positive-earnings-missing":focalPe===null?"pe-incompatible":!sic?"industry-unverified":"peers-insufficient";
   }else if(axis==="growth"){
    missing.growth=f?.revenue==null||!Number.isFinite(f.revenue)?"sales-missing":"prior-sales-missing";
   }else if(axis==="profitability"){
    missing.profitability=!positive(f?.revenue)?"sales-missing":facts.netMargin===null?"profit-missing":"cash-flow-missing";
   }else{
    missing.health=!balance?"balance-stale":!sic||!/^\d{4}$/.test(sic)?"industry-unverified":
     Number(sic)>=6000&&Number(sic)<=6799?"health-incompatible":
     facts.liabilitiesToAssets===null||!Number.isFinite(facts.liabilitiesToAssets)||facts.liabilitiesToAssets<0?"balance-missing":"liquidity-missing";
   }
  }
  // A loss leaves no P/E. Compare the same way a loss-making company is usually valued: on sales, or on book value without sales.
  // The app applies this only if its fresher annual-filing check also finds no positive earnings.
  if(scores.value===null&&missing.value==="positive-earnings-missing"&&sic&&/^\d{4}$/.test(sic)){
   const basis:ValueBasis|null=positive(f?.revenue)?"sales":positive(f?.equity)?"book":null;
   const focal=basis?multiple(row,basis):null;
   if(basis&&focal!==null){
    const measure=(candidate:SnapshotSymbolRow)=>multiple(candidate,basis);
    let peers=peerMultiples(issuer,sic,measure,false),wider=false;
    if(peers.length<minValuePeers){const group=peerMultiples(issuer,sic,measure,true);if(group.length>=minValuePeers){peers=group;wider=true;}}
    const score=relativeMultipleScore(focal,peers);
    if(score!==null){
     valueAlternatives[row.symbol]={basis,score,peers:peers.length,moreExpensiveThan:cheaperPeers(focal,peers),...(wider?{wider:true}:{})};valuePeers[row.symbol]=peers.length;
     if(wider)valueWiderIndustry[row.symbol]=true;
    }
   }
  }
  if(scores.value===null&&sic&&/^\d{4}$/.test(sic)){
   const focal=eligibleClose(row);
   if(focal){
    const seen=new Set([focal.issuer]);
    const peers=[];
    for(const peer of (byIndustry.get(sic)??[]).slice(0,32)){
     if(peer.industry?.sic!==sic)continue;
     const candidate=eligibleClose(peer,true);
     if(!candidate||seen.has(candidate.issuer))continue;
     seen.add(candidate.issuer);peers.push(candidate);
     if(peers.length===maxValueFilingPeers)break;
    }
    if(peers.length>=3)valueCandidates[row.symbol]={focal,peers};
   }
  }
  if(Object.keys(missing).length)reasons[row.symbol]=missing;
 }
 const annualPriority=rows.filter(row=>row.session?.date===meta.session&&positive(row.session.close)&&positive(row.session.volume))
  .map(row=>({symbol:row.symbol,volume:row.session!.close*row.session!.volume}))
  .filter(item=>Number.isFinite(item.volume)).sort((a,b)=>b.volume-a.volume||a.symbol.localeCompare(b.symbol)).map(item=>item.symbol);
 const valueBatch=Object.fromEntries(annualPriority.filter(symbol=>Object.hasOwn(valueCandidates,symbol)).slice(0,2).map(symbol=>[symbol,valueCandidates[symbol]]));
 return {...(Object.keys(valueBatch).length?{valueCandidates:valueBatch}:{}),...(Object.keys(valueAlternatives).length?{valueAlternatives}:{}),annualPriority,session:meta.session,generatedAt:meta.generatedAt,source:"Radar cached listings and SEC EDGAR XBRL frames",fiscalYear:annual?current!.fiscalYear:null,balanceSheet:balance?current!.balanceSheet:null,fundamentalsFetchedAt:current?.fetchedAt??null,issuers,reasons,...(Object.keys(growthYears).length?{growthYears}:{}),...(Object.keys(valuePeers).length?{valuePeers}:{}),...(Object.keys(healthCashDebt).length?{healthCashDebt}:{}),...(Object.keys(valueWiderIndustry).length?{valueWiderIndustry}:{}),...(Object.keys(scoreInputs).length?{scoreInputs}:{})};
}
