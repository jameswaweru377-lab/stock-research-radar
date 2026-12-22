import type {AnnualFilingGrowth,AnnualFilingHealth,AnnualFilingProfitability} from "./sec/annual-growth";
import type {ValueSplitAdjustment} from "./portfolio-value-basis";
import type {Holding} from "./personal-holdings";
import {exactHoldingTicker} from "./portfolio-delayed";

export const companyAxes=["value","growth","profitability","health"] as const;
export type CompanyAxis=typeof companyAxes[number];
export type SnowflakeAxis=CompanyAxis|"diversification";
export const snowflakeReasonText={
 "fund":"Fund or ETF. The Snowflake does not look through to the companies inside it.",
 "share-class-unsupported":"Radar cannot safely use this share class in the Snowflake.",
 "issuer-unverified":"Radar’s listing has no verified SEC company ID.",
 "cache-missing":"Radar has not loaded a usable SEC fundamentals file.",
 "cache-stale":"Radar’s saved SEC file is too old.",
 "cache-issuer-missing":"This older SEC record lacks a verified company ID. The normal refresh can resolve this.",
 "issuer-mismatch":"The company IDs in the listing and SEC snapshot disagree.",
 "fact-row-missing":"This company is not in Radar’s current SEC snapshot.",
 "fact-quality-hold":"Radar’s data checks flagged this record. It was not scored.",
 "annual-stale":"Radar has no recent annual filing period for this measure.",
 "balance-stale":"Radar has no recent balance-sheet period for this measure.",
 "close-missing":"The latest completed-session closing price is unavailable.",
 "shares-incompatible":"A usable company share count for this share class is unavailable.",
 "positive-earnings-missing":"The saved annual earnings are missing or not positive, so P/E cannot be used.",
 "pe-incompatible":"Radar could not calculate a usable P/E from the saved inputs.",
 "industry-unverified":"No verified industry code for a fair comparison.",
 "peers-insufficient":"Fewer than five companies in its industry or wider industry group have usable P/E ratios.",
 "value-filing-unverified":"Radar could not verify positive earnings per share from the latest annual filing.",
 "value-share-basis-unverified":"Radar could not verify that the annual earnings and closing price use the same share basis.",
 "value-actions-disabled":"The live split-data check is not enabled or configured in Radar.",
 "value-actions-denied":"The split-data provider denied Radar’s request.",
 "value-actions-limited":"The provider is limiting split-data requests. No retry was sent.",
 "value-actions-incomplete":"The split-data response was incomplete or could not be verified.",
 "value-actions-busy":"Another split-data lookup was in progress. No second request was sent.",
 "value-actions-unavailable":"Radar could not retrieve a usable split-data response.",
 "value-actions-unconfirmed":"A filing indicates a split, but the provider did not return a matching split record.",
 "value-filing-peers-insufficient":"Fewer than three same-industry peers passed the annual filing, period, price and share checks.",
 "sales-missing":"No current annual revenue is in Radar’s SEC data. Companies without product sales yet report none.",
 "prior-sales-missing":"Comparable, positive prior-year revenue is unavailable.",
 "profit-missing":"A usable annual profit margin is unavailable.",
 "cash-flow-missing":"A usable free-cash-flow margin is unavailable. It needs cash flow, capital spending and revenue.",
 "health-incompatible":"This industry’s balance sheets aren’t comparable under these rules.",
 "balance-missing":"Radar lacks usable total assets or liabilities for this period.",
 "liquidity-missing":"Radar lacks a usable current-assets-to-current-liabilities ratio.",
 "value-missing":"This holding has no saved value, so its portfolio weight is unknown.",
 "label-unverified":"This holding doesn’t have an exact ticker label.",
 "outside-lookup":"Outside the 30-ticker evidence lookup limit.",
 "evidence-unavailable":"Radar couldn’t load the evidence. That doesn’t mean the company didn’t report it.",
 "listing-not-matched":"Radar did not find a matching security in the current listings snapshot.",
 "reason-not-recorded":"There is not enough verified evidence, and this response didn’t record the specific reason.",
} as const;
export type SnowflakeReason=keyof typeof snowflakeReasonText;
export type IssuerEvidence={issuer:string} & Record<CompanyAxis,number|null>;
export type ValueCandidate={symbol:string;issuer:string;close:number};
export type ValuePeerChecks={accepted:number;deadline:number;fetchFailed:number;filing:number;basis:number;period:number;price:number;duplicate:number};
export type SnowflakeEvidence={valuePeerChecks?:Record<string,ValuePeerChecks>;valueCandidates?:Record<string,{focal:ValueCandidate;peers:ValueCandidate[]}>;valueFilings?:Record<string,{latestEnd:string;sourceUrl:string;adjustment?:ValueSplitAdjustment|null;moreExpensiveThan?:number;peers:{symbol:string;latestEnd:string;sourceUrl:string;adjustment?:ValueSplitAdjustment|null}[]}>;annualPriority?:string[];session:string;generatedAt:string;source:string;fiscalYear:string|null;balanceSheet:string|null;fundamentalsFetchedAt:string|null;issuers:Record<string,IssuerEvidence>;reasons?:Record<string,Partial<Record<SnowflakeAxis,SnowflakeReason>>>;growthFilings?:Record<string,AnnualFilingGrowth>;profitabilityFilings?:Record<string,AnnualFilingProfitability>;healthFilings?:Record<string,AnnualFilingHealth>;valueAlternatives?:Record<string,{basis:ValueBasis;score:number;peers:number;moreExpensiveThan?:number;wider?:boolean}>;valueBasis?:Record<string,ValueBasis>;growthYears?:Record<string,number>;valuePeers?:Record<string,number>;healthCashDebt?:Record<string,boolean>;
 /** Holdings whose Value used their wider industry group (first three SIC digits), because their own had fewer than five priced peers. */
 valueWiderIndustry?:Record<string,boolean>;
 /** Holdings scored on their latest twelve months (Growth, Profitability, Health), with the period end. */
 twelveMonths?:Record<string,{end:string;axes:CompanyAxis[];sourceUrl:string;growthYears?:number;balanceDate?:string;cashDebt?:boolean}>;
 /** The figures behind each holding's scores, so the page can say why a score is low. */
 scoreInputs?:Record<string,ScoreInputs>};
/** Sales in USD (from and to), margins and percentages as percent, ratios as plain numbers. */
export type ScoreInputs={
 growth?:{percent:number;years:number;from?:number;to?:number;end?:string};
 profitability?:{netMargin:number;fcfMargin?:number;end?:string};
 health?:{liabilitiesToAssets:number;currentRatio:number;cashDebt?:number;date?:string};
 value?:{basis:"earnings"|ValueBasis;moreExpensiveThan:number;peers:number;wider?:boolean};
};
/** How many comparison multiples are lower than the holding's own (it costs more than these). */
export const cheaperPeers=(focal:number,peers:readonly number[])=>peers.filter(p=>p<focal).length;
export type SnowflakeFacts={annual:boolean;balance:boolean;pe:number|null;peerPes:readonly number[];revenueGrowth:number|null;netMargin:number|null;fcfMargin:number|null;liabilitiesToAssets:number|null;currentRatio:number|null;cashDebt?:number|null;sic:string|null};

const finite=(n:number|null|undefined):n is number=>typeof n==="number"&&Number.isFinite(n);
const clamp=(n:number)=>Math.max(0,Math.min(100,n));
/** Average yearly sales growth (compound) over the longest span up to three years with positive sales at the start.
 * Revenues are newest first. Fewer reported years give a shorter span, which the card names. */
export function averageSalesGrowth(revenues:readonly (number|null|undefined)[]):{percent:number;years:number}|null{
 const latest=revenues[0];
 if(!finite(latest)||latest<0)return null;
 for(let years=Math.min(3,revenues.length-1);years>=1;years--){
  const start=revenues[years];
  if(!finite(start)||start<=0)continue;
  const percent=((latest/start)**(1/years)-1)*100;
  if(Number.isFinite(percent))return {percent,years};
 }
 return null;
}
export const reportedGrowthScore=(growth:number|null|undefined)=>finite(growth)?clamp(50+2*growth):null;
export const netMarginScore=(net:number|null|undefined)=>finite(net)?clamp(50+2*net):null;
export const profitabilityScore=(net:number|null|undefined,fcf:number|null|undefined)=>finite(net)&&finite(fcf)?(clamp(50+2*net)+clamp(50+2*fcf))/2:null;
/** Reported borrowings: total long-term debt (which includes current maturities), or its noncurrent and current parts
 * when both are reported, plus short-term borrowings where reported. Null when no long-term total is known: an untagged
 * debt line is unknown, never zero. */
export function reportedDebt(f:{longTermDebt?:number|null;longTermDebtNoncurrent?:number|null;longTermDebtCurrent?:number|null;shortTermBorrowings?:number|null}){
 const longTerm=finite(f.longTermDebt)?f.longTermDebt:finite(f.longTermDebtNoncurrent)&&finite(f.longTermDebtCurrent)?f.longTermDebtNoncurrent+f.longTermDebtCurrent:null;
 if(longTerm===null||longTerm<0)return null;
 const short=finite(f.shortTermBorrowings)&&f.shortTermBorrowings>0?f.shortTermBorrowings:0;
 return longTerm+short;
}
/** Cash against debt: 100 when cash covers all reported debt (or there is none), falling to 0 with no cash. */
export const cashToDebtScore=(cash:number|null|undefined,debt:number|null|undefined)=>
 finite(cash)&&cash>=0&&finite(debt)&&debt>=0?debt===0?100:clamp(100*cash/debt):null;
/** Debt to assets and short-term liquidity, plus cash against debt where the filer reports both. */
export const healthScore=(liabilitiesToAssets:number|null|undefined,currentRatio:number|null|undefined,cashDebt?:number|null)=>
 finite(liabilitiesToAssets)&&liabilitiesToAssets>=0&&finite(currentRatio)&&currentRatio>=0
  ?finite(cashDebt)?(clamp(100-125*liabilitiesToAssets)+clamp(50*currentRatio)+cashDebt)/3:(clamp(100-125*liabilitiesToAssets)+clamp(50*currentRatio))/2:null;
const validPe=(n:number|null):n is number=>finite(n)&&n>=1;

/** Same-industry companies a Value percentile needs. Five keeps one company from moving a score by a third or more. */
export const minValuePeers=5;
/** The annual-filing Value check can verify at most five peers per request (see maxValueFilingPeers), so it needs three. */
export const minFilingValuePeers=3;
/** Percentile against same-industry peers on one positive multiple (lower is cheaper). Ties count half. */
export function relativeMultipleScore(value:number|null,peers:readonly number[],min=minValuePeers){
 const valid=(n:number|null):n is number=>finite(n)&&n>0;
 const usable=peers.filter(valid);
 return valid(value)&&usable.length>=min?100*usable.reduce((s,p)=>s+(p>value?1:p===value?.5:0),0)/usable.length:null;
}
/** Loss-making companies have no usable P/E: compare price to sales, or price to book value when there are no sales. */
export type ValueBasis="sales"|"book";
export const financialSic=(sic:string|null)=>sic!==null&&/^\d{4}$/.test(sic)&&Number(sic)>=6000&&Number(sic)<=6799;
export function relativePeScore(pe:number|null,peerPes:readonly number[],min=minValuePeers){
 const peers=peerPes.filter(validPe);
 return validPe(pe)&&peers.length>=min?100*peers.reduce((s,p)=>s+(p>pe?1:p===pe?.5:0),0)/peers.length:null;
}

export function issuerSnowflake(f:SnowflakeFacts):Record<CompanyAxis,number|null>{
 const comparableBalance=f.sic!==null&&/^\d{4}$/.test(f.sic)&&!(Number(f.sic)>=6000&&Number(f.sic)<=6799);
 return {
  value:f.annual?relativePeScore(f.pe,f.peerPes):null,
  growth:f.annual?reportedGrowthScore(f.revenueGrowth):null,
  // A lender's operating cash flow mostly moves loans and deposits, so free cash flow says little about its profit: banks,
  // insurers and other financial filers are scored on net margin alone.
  profitability:!f.annual?null:financialSic(f.sic)?netMarginScore(f.netMargin):profitabilityScore(f.netMargin,f.fcfMargin),
  health:f.balance&&comparableBalance?healthScore(f.liabilitiesToAssets,f.currentRatio,f.cashDebt):null,
 };
}

/** Same-industry peers offered to the annual-filing Value check. Two focal holdings with five peers each fill the
 * one split-data batch of at most twelve symbols; more would leave every share basis unverified. */
export const maxValueFilingPeers=5;
export const minSnowflakeCoverage=.6;
/** holdings: every covered company, largest share of recorded value first. */
type AxisReading={score:number|null;coverage:number;holdings:{label:string;weight:number;score:number}[]};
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
  if(coverage<minSnowflakeCoverage||!covered)return {score:null,coverage,holdings:[]};
  return {coverage,score:companies.reduce((s,x)=>s+x.scored[name].weighted,0)/covered,
   holdings:companies.filter(x=>x.scored[name].cents>0).map(x=>({label:[...x.labels].sort().join(" / "),weight:x.scored[name].cents/total,score:x.scored[name].weighted/x.scored[name].cents}))
    .sort((a,b)=>b.weight-a.weight||a.label.localeCompare(b.label))};
 };
 const identified=companies.reduce((s,x)=>s+x.cents,0);
 const coverage=total>0?identified/total:0;
 const diversification:AxisReading={coverage,score:coverage>=minSnowflakeCoverage&&identified>0?clamp(100*(1-companies.reduce((s,x)=>s+(x.cents/identified)**2,0))):null,
  holdings:coverage>=minSnowflakeCoverage&&identified>0?companies.map(x=>({label:[...x.labels].sort().join(" / "),weight:x.cents/total,score:100*x.cents/identified})).sort((a,b)=>b.weight-a.weight||a.label.localeCompare(b.label)):[]};
 return {axes:{value:axis("value"),growth:axis("growth"),profitability:axis("profitability"),health:axis("health"),diversification},missingValues:rows.filter(r=>r.valueCents===null).length};
}

/** The portfolio join stays in this browser. The provider never sees weights or account labels. */
export function snowflakeCoverageGaps(rows:readonly Holding[],axis:SnowflakeAxis,evidence:SnowflakeEvidence|null,requested:readonly string[]){
 const total=rows.reduce((sum,row)=>sum+(row.valueCents??0),0), requestedSet=new Set(requested);
 const groups=new Map<string,{label:string;reason:SnowflakeReason;cents:number|null}>();
 for(const row of rows){
  if(row.valueCents===0)continue;
  const symbol=exactHoldingTicker(row.label);
  let reason:SnowflakeReason;
  if(row.valueCents===null)reason="value-missing";
  else if(!symbol)reason="label-unverified";
  else if(!requestedSet.has(symbol))reason="outside-lookup";
  else if(!evidence)reason="evidence-unavailable";
  else{
   const issuer=Object.hasOwn(evidence.issuers,symbol)?evidence.issuers[symbol]:undefined;
   const score=axis==="diversification"?null:issuer?.[axis];
   if(issuer&&(axis==="diversification"||(finite(score)&&score>=0&&score<=100)))continue;
   const detail=evidence.reasons&&Object.hasOwn(evidence.reasons,symbol)?evidence.reasons[symbol]?.[axis]:null;
   reason=detail&&Object.hasOwn(snowflakeReasonText,detail)?detail:!issuer&&evidence.reasons?"listing-not-matched":"reason-not-recorded";
  }
  const key=JSON.stringify([row.label,reason]), prior=groups.get(key);
  groups.set(key,{label:row.label,reason,cents:row.valueCents===null?null:(prior?.cents??0)+row.valueCents});
 }
 return [...groups.values()].sort((a,b)=>(b.cents??-1)-(a.cents??-1)||a.label.localeCompare(b.label))
  .map(({label,reason,cents})=>({label,reason,weight:cents===null||total<=0?null:cents/total}));
}

/**
 * Score a loss-making holding on price to sales (or book value) only after every P/E route has failed for that reason:
 * the saved annual earnings and, where it ran, the latest annual-filing check both found no positive earnings.
 * The alternatives are removed from the reply either way.
 */
export function applyValueAlternatives(evidence:SnowflakeEvidence):SnowflakeEvidence{
 const {valueAlternatives,...rest}=evidence;
 if(!valueAlternatives)return rest;
 const issuers={...rest.issuers},reasons={...rest.reasons},valueBasis={...rest.valueBasis},scoreInputs={...rest.scoreInputs};
 let changed=false;
 for(const [symbol,alternative] of Object.entries(valueAlternatives)){
  const row=Object.hasOwn(issuers,symbol)?issuers[symbol]:undefined;
  if(!row||row.value!==null||reasons[symbol]?.value!=="positive-earnings-missing")continue;
  if(!finite(alternative.score)||alternative.score<0||alternative.score>100||alternative.peers<minValuePeers)continue;
  issuers[symbol]={...row,value:alternative.score};valueBasis[symbol]=alternative.basis;changed=true;
  if(alternative.moreExpensiveThan!==undefined)scoreInputs[symbol]={...scoreInputs[symbol],value:{basis:alternative.basis,moreExpensiveThan:alternative.moreExpensiveThan,peers:alternative.peers,...(alternative.wider?{wider:true}:{})}};
  const remaining={...reasons[symbol]};delete remaining.value;
  if(Object.keys(remaining).length)reasons[symbol]=remaining;else delete reasons[symbol];
 }
 return changed?{...rest,issuers,reasons,valueBasis,...(Object.keys(scoreInputs).length?{scoreInputs}:{})}:rest;
}

const band=(score:number,levels:readonly [number,string][])=>levels.find(([min])=>score>=min)?.[1]??levels.at(-1)![1];
const meaningWords:Record<CompanyAxis,{levels:[number,string][];best:string;worst:string}>={
 value:{levels:[[65,"cheaper than most similar companies"],[35,"priced about in line with similar companies"],[0,"more expensive than most similar companies"]],best:"Best value",worst:"Priciest"},
 growth:{levels:[[75,"growing fast"],[55,"growing"],[45,"about flat"],[0,"shrinking"]],best:"Fastest growth",worst:"Slowest"},
 profitability:{levels:[[70,"very profitable and turning profit into cash"],[55,"profitable"],[45,"around break-even"],[0,"losing money or using up cash"]],best:"Most profitable",worst:"Least profitable"},
 health:{levels:[[70,"strong, with debts well covered"],[50,"adequate"],[0,"stretched, with high debts next to assets or cash"]],best:"Strongest balance sheet",worst:"Weakest"},
};
const wholePct=(v:number)=>Math.round(v*100)+"%";

/** What a measure says about this portfolio, in plain words, built only from its own scores and holdings. */
export function snowflakeMeaning(axis:CompanyAxis|"diversification",reading:AxisReading):string[]{
 if(reading.score===null||!reading.holdings.length)return [];
 const lines:string[]=[];
 if(axis==="diversification"){
  const [largest]=reading.holdings,spread=1/Math.max(1e-9,1-reading.score/100);
  lines.push("Your largest company, "+largest.label+", is "+wholePct(largest.weight)+" of your value. Your money is spread about as much as "+Math.max(1,Math.round(spread))+" equal holdings would be.");
  return lines;
 }
 const words=meaningWords[axis],scored=reading.holdings;
 const subject=axis==="health"?"Your companies’ balance sheets are":"Your companies are";
 lines.push(subject+" "+band(reading.score,words.levels)+" on average ("+Math.round(reading.score)+"/100).");
 // Name the extremes among positions big enough to matter, so a tiny holding doesn't headline.
 const sizable=scored.filter(h=>h.weight>=.02),pool=sizable.length>=2?sizable:scored;
 const best=pool.reduce((a,b)=>b.score>a.score?b:a),worst=pool.reduce((a,b)=>b.score<a.score?b:a);
 if(best!==worst)lines.push(words.best+": "+best.label+" ("+Math.round(best.score)+"). "+words.worst+": "+worst.label+" ("+Math.round(worst.score)+").");
 if(reading.coverage<.995)lines.push(wholePct(1-reading.coverage)+" of your value isn’t in this score, because those companies couldn’t be scored on it (see Holdings & evidence for why).");
 return lines;
}

/** A measure scores "low" below this. */
export const lowScore=35;
const usd=(n:number)=>{
 const a=Math.abs(n),sign=n<0?"−":"";
 return sign+(a>=1e9?"$"+(a/1e9).toFixed(1)+" billion":a>=1e6?"$"+(a/1e6).toFixed(1)+" million":a>=1e3?"$"+Math.round(a/1e3)+" thousand":"$"+Math.round(a));
};
const whole=(n:number)=>String(Math.round(Math.abs(n)));
const basisWords={earnings:"price to earnings",sales:"price to sales",book:"price to book value"} as const;

/** Why a holding scored low on one measure, in plain words, from the figures behind the score. Null when those figures are not available. */
export function lowScoreReason(axis:CompanyAxis,score:number,inputs:ScoreInputs|undefined,period:string|null):string|null{
 const when=period??"its latest reported year";
 if(axis==="growth"&&inputs?.growth){
  const g=inputs.growth,years=g.years+" year"+(g.years===1?"":"s"),pace=(g.percent<0?"a fall of about ":"growth of about ")+whole(g.percent)+"% a year";
  const text=g.from!==undefined&&g.to!==undefined
   ?"Sales were "+usd(g.to)+" in "+when+", "+(g.to<g.from?"down":"up")+" from "+usd(g.from)+" "+years+" earlier: "+pace+"."
   :"Sales "+(g.percent<0?"fell":"grew")+" about "+whole(g.percent)+"% a year over "+years+", measured up to "+when+".";
  return text+(score<=0?" A fall of 25% a year or more scores 0.":" Flat sales score 50.");
 }
 if(axis==="profitability"&&inputs?.profitability){
  const p=inputs.profitability;
  let text=p.netMargin<0?"In "+when+" it lost money: the loss was "+whole(p.netMargin)+"% of sales":"In "+when+" profit was only "+(Math.round(p.netMargin*10)/10)+"% of sales";
  if(p.fcfMargin!==undefined)text+=", and free cash flow was "+(p.fcfMargin<0?"−":"")+whole(p.fcfMargin)+"% of sales";
  return text+"."+(score<=0?" Margins of −25% or worse score 0.":" A zero margin scores 50.");
 }
 if(axis==="health"&&inputs?.health){
  const h=inputs.health;
  let text="Its liabilities are "+whole(h.liabilitiesToAssets*100)+"% of its assets, and its current assets cover its short-term bills "+h.currentRatio.toFixed(1)+" times";
  if(h.cashDebt!==undefined)text+=", while its cash covers "+whole(h.cashDebt)+"% of its borrowings";
  return text+"."+(h.liabilitiesToAssets>=.8?" Liabilities at 80% of assets or more score 0 on that part.":"");
 }
 if(axis==="value"&&inputs?.value){
  const v=inputs.value;
  return "On "+basisWords[v.basis]+", it costs more than "+v.moreExpensiveThan+" of the "+v.peers+" similar companies it’s compared with"+(v.wider?" in its wider industry group":"")+".";
 }
 return null;
}

export type LowScoreHolding={label:string;weight:number;items:{axis:CompanyAxis;score:number;reason:string|null}[]};
/** Every holding with a low company measure, largest position first, with why each is low. */
export function lowScoreHoldings(profile:{axes:Record<CompanyAxis,AxisReading>},evidence:SnowflakeEvidence):LowScoreHolding[]{
 const out=new Map<string,LowScoreHolding>();
 const symbolOf=(label:string,find:(symbol:string)=>unknown)=>label.split(" / ").find(symbol=>find(symbol)!==undefined)??label.split(" / ")[0];
 for(const axis of companyAxes){
  for(const h of profile.axes[axis].holdings){
   if(h.score>=lowScore)continue;
   const symbol=symbolOf(h.label,s=>axis==="value"?evidence.scoreInputs?.[s]?.value??evidence.valueFilings?.[s]:evidence.scoreInputs?.[s]?.[axis]);
   let inputs=evidence.scoreInputs?.[symbol];
   const filing=evidence.valueFilings?.[symbol];
   if(axis==="value"&&!inputs?.value&&filing?.moreExpensiveThan!==undefined)inputs={...inputs,value:{basis:"earnings",moreExpensiveThan:filing.moreExpensiveThan,peers:filing.peers.length}};
   const end=inputs?.[axis]&&"end" in inputs[axis]!?(inputs[axis] as {end?:string}).end:undefined;
   const year=evidence.fiscalYear?.match(/^CY(\d{4})$/)?.[1];
   const period=axis==="health"
    ?(inputs?.health?.date?"its balance sheet at "+inputs.health.date:year?"its "+year+" year-end balance sheet":null)
    :evidence.twelveMonths?.[symbol]?.axes.includes(axis)&&end?"the 12 months to "+end:end?"the year ended "+end:year?"its "+year+" full year":null;
   const item={axis,score:h.score,reason:lowScoreReason(axis,h.score,inputs,axis==="health"?null:period)};
   if(axis==="health"&&item.reason&&period)item.reason=item.reason.replace(/^Its /,"On "+period+", its ");
   const entry=out.get(h.label)??{label:h.label,weight:h.weight,items:[]};
   entry.weight=Math.max(entry.weight,h.weight);entry.items.push(item);out.set(h.label,entry);
  }
 }
 return [...out.values()].sort((a,b)=>b.weight-a.weight||a.label.localeCompare(b.label));
}
