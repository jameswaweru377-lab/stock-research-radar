/** Market-wide company fundamentals from the SEC's official XBRL "frames" API.
 * One frames request returns one reported fact for every filer in one calendar period,
 * so about fourteen requests cover thousands of listed companies. Facts are reported
 * accounting values, not quotes; valuation multiples combine them with the completed
 * session close and are labelled as estimates.
 * SEC Fair Access: descriptive User-Agent with contact, sequential requests, cached weekly. */
import {parseFrame,parseTickers} from "./sec-quality";
import {classifyLifecycle,PHASE_ORDER,type LifecyclePhase,type LifecycleStatus,type PhaseYear} from "../sec/lifecycle-phase";

/** R2 key of the weekly SEC frames file the listings Worker writes (with customMetadata.fetchedAt). */
export const secFramesKey="fundamentals/sec-frames-v1.json";
export type SecFundamentals={
 revenue:number|null;revenuePrior:number|null;netIncome:number|null;
 operatingCashFlow:number|null;capex:number|null;dilutedShares:number|null;
 assets:number|null;liabilities:number|null;equity:number|null;
 currentAssets:number|null;currentLiabilities:number|null;
 /** Year-end cash and reported borrowings (see reportedDebt). Absent in older files. */
 cash?:number|null;longTermDebt?:number|null;longTermDebtNoncurrent?:number|null;longTermDebtCurrent?:number|null;shortTermBorrowings?:number|null;
 /** Full-year dividends (per share declared or paid, and cash paid). Absent in older files. */
 dividendsPerShare?:number|null;dividendsPaid?:number|null;
 /** Latest calendar quarter from 10-Qs and the same quarter a year earlier. Absent in older files. */
 quarterRevenue?:number|null;quarterRevenuePrior?:number|null;quarterNetIncome?:number|null;quarterNetIncomePrior?:number|null;
 /** Lifecycle-phase inputs, newest calendar year first: revenue and operating income for 4 years,
  * the rest for 3. Absent in files written before lifecycle-v1. */
 years?:{revenue:(number|null)[];operatingIncome:(number|null)[];operatingCashFlow:(number|null)[];capex:(number|null)[];dividendsPaid:(number|null)[];buybacks:(number|null)[];acquisitions:(number|null)[]};
 /** Another ticker of the same SEC filer is listed first, usually because this one is a preferred share,
  * a note or a second class. Its price does not go with the filer's common shares, so price-based figures stay blank. */
 otherClass?:boolean;
 /** SEC filer identity at the time the frames were assembled. */
 cik?:string;
};
export type SecFundamentalsFile={version:1;fetchedAt:string;fiscalYear:string;balanceSheet:string;source:string;byTicker:Record<string,SecFundamentals>;
 /** Calendar quarter of the quarter figures, such as CY2026Q3; absent when SEC had too few filers. */
 quarter?:string;
 /** Weekly data check (sec-data-check.ts); absent in files written before it existed. */
 checks?:Record<string,import("./sec-data-check").DataCheck>};
/** Values shown in the screener. Percentages are percentage points. */
export type ScreenFundamentals={
 fiscalYear:string;revenue:number|null;netIncome:number|null;freeCashFlow:number|null;
 revenueGrowth:number|null;netMargin:number|null;fcfMargin:number|null;roe:number|null;
 liabilitiesToEquity:number|null;currentRatio:number|null;
 marketCap:number|null;pe:number|null;ps:number|null;pfcf:number|null;
 /** Set when P/E uses the last four quarters' profit rather than the yearly filing. */
 peBasis?:string;
 /** Percentage points. Optional so older callers and fixtures still type-check. */
 dividendYield?:number|null;payoutRatio?:number|null;
 quarter?:string|null;quarterRevenue?:number|null;quarterRevenueGrowth?:number|null;quarterNetIncome?:number|null;quarterEarningsGrowth?:number|null;
 /** Lifecycle phase (lifecycle-v1) from calendar-year SEC frames. Percentages are percentage points. */
 lifecycle?:{status:LifecycleStatus;phase:LifecyclePhase|null;rank:number|null;confidence:"high"|"low"|null;reason:string;growth:number|null;margin:number|null;marginTrend:number|null;cashReturn:number|null};
};

type Frame=Map<number,number>;
const DAY=86400000;
/** Latest calendar year whose annual reports are mostly filed (10-Ks are due within 60 to 90 days). */
export function fundamentalYear(now:Date){return new Date(now.valueOf()-105*DAY).getUTCFullYear()-1;}

const duration=["Revenues","RevenueFromContractWithCustomerExcludingAssessedTax","NetIncomeLoss","NetCashProvidedByUsedInOperatingActivities","PaymentsToAcquirePropertyPlantAndEquipment"] as const;
const instant=["Assets","Liabilities","StockholdersEquity","AssetsCurrent","LiabilitiesCurrent"] as const;
/** Optional year-end cash and borrowings for Health's cash-against-debt part. A missing frame leaves them blank. */
const debtInstant=["CashAndCashEquivalentsAtCarryingValue","LongTermDebt","LongTermDebtNoncurrent","LongTermDebtCurrent","ShortTermBorrowings"] as const;
/** Used only where a filer has no main fact: profit including minority interests less the minority share (an accounting identity),
 * the single basic-and-diluted share count companies report when the two are equal, and basic shares for a loss year
 * (in a loss year every potential share is antidilutive, so diluted shares equal basic shares under ASC 260). */
const fallbackDuration=["ProfitLoss","NetIncomeLossAttributableToNoncontrollingInterest","WeightedAverageNumberOfShareOutstandingBasicAndDiluted","WeightedAverageNumberOfSharesOutstandingBasic","PaymentsToAcquireProductiveAssets"] as const;
const dividendTags=[["CommonStockDividendsPerShareDeclared","USD-per-shares"],["CommonStockDividendsPerShareCashPaid","USD-per-shares"],["PaymentsOfDividendsCommonStock","USD"],["PaymentsOfDividends","USD"]] as const;
type QuarterTag="Revenues"|"RevenueFromContractWithCustomerExcludingAssessedTax"|"NetIncomeLoss";
type QuarterFrames=Partial<Record<QuarterTag,Frame|null>>;
/** Calendar-year frames for the lifecycle phase. Index 0 is the file's year, 1 the year before, and so on. */
export type LifecycleFrames={revenue:Record<number,QuarterFrames>;operatingIncome:Record<number,Frame|null>;operatingCashFlow:Record<number,Frame|null>;capex:Record<number,Frame|null>;
 dividends:Record<number,{common:Frame|null;all:Frame|null}>;buybacks:Record<number,Frame|null>;acquisitions:Record<number,Frame|null>};
export type FundamentalFrames={year:number;lifecycle?:LifecycleFrames;current:Partial<Record<typeof duration[number]|"WeightedAverageNumberOfDilutedSharesOutstanding"|typeof fallbackDuration[number],Frame|null>>;prior:Partial<Record<"Revenues"|"RevenueFromContractWithCustomerExcludingAssessedTax",Frame|null>>;balance:Partial<Record<typeof instant[number]|typeof debtInstant[number],Frame|null>>;
 dividends?:Partial<Record<typeof dividendTags[number][0],Frame|null>>;quarter?:{period:string;current:QuarterFrames;prior:QuarterFrames}};

/** Latest calendar quarter whose 10-Qs are mostly filed (due 40 to 45 days after quarter end). */
export function latestQuarter(now:Date){
 const d=new Date(now.valueOf()-45*DAY),q=Math.floor(d.getUTCMonth()/3);
 return q===0?{year:d.getUTCFullYear()-1,q:4}:{year:d.getUTCFullYear(),q};
}
const previousQuarter=(p:{year:number;q:number})=>p.q===1?{year:p.year-1,q:4}:{year:p.year,q:p.q-1};
const quarterPeriod=(p:{year:number;q:number})=>`CY${p.year}Q${p.q}`;

const pick=(...values:(number|undefined)[])=>{for(const v of values)if(v!==undefined&&Number.isFinite(v))return v;return null;};
/** Profit attributable to the company: consolidated profit less the minority share, which filers with minority interests must report. */
const netOfMinority=(profit:number|undefined,minority:number|undefined)=>profit!==undefined&&Number.isFinite(profit)?profit-(minority!==undefined&&Number.isFinite(minority)?minority:0):undefined;
/** Join frames to tickers. Revenue uses the general tag first, then the ASC 606 tag. */
export function buildFundamentals(tickers:Record<string,number>,frames:FundamentalFrames):Record<string,SecFundamentals>{
 const {current:c,prior:p,balance:b}=frames,out:Record<string,SecFundamentals>={},seen=new Set<number>();
 // SEC lists a filer's main ticker first; later tickers of the same filer are preferreds, notes or other classes.
 for(const [ticker,cik] of Object.entries(tickers)){
  const otherClass=seen.has(cik);seen.add(cik);
  const row:SecFundamentals={
   revenue:pick(c.Revenues?.get(cik),c.RevenueFromContractWithCustomerExcludingAssessedTax?.get(cik)),
   revenuePrior:pick(p.Revenues?.get(cik),p.RevenueFromContractWithCustomerExcludingAssessedTax?.get(cik)),
   netIncome:pick(c.NetIncomeLoss?.get(cik),netOfMinority(c.ProfitLoss?.get(cik),c.NetIncomeLossAttributableToNoncontrollingInterest?.get(cik))),operatingCashFlow:pick(c.NetCashProvidedByUsedInOperatingActivities?.get(cik)),
   // NVIDIA, Amazon and others file capital spending as "productive assets" instead.
   capex:pick(c.PaymentsToAcquirePropertyPlantAndEquipment?.get(cik),c.PaymentsToAcquireProductiveAssets?.get(cik)),dilutedShares:null,
   assets:pick(b.Assets?.get(cik)),liabilities:pick(b.Liabilities?.get(cik)),equity:pick(b.StockholdersEquity?.get(cik)),
   currentAssets:pick(b.AssetsCurrent?.get(cik)),currentLiabilities:pick(b.LiabilitiesCurrent?.get(cik)),
  };
  const lossYear=row.netIncome!==null&&row.netIncome<0;
  row.dilutedShares=pick(c.WeightedAverageNumberOfDilutedSharesOutstanding?.get(cik),c.WeightedAverageNumberOfShareOutstandingBasicAndDiluted?.get(cik),
   lossYear?c.WeightedAverageNumberOfSharesOutstandingBasic?.get(cik):undefined);
  // Only reported values are stored, keeping the weekly file small.
  for(const [field,tag] of [["cash","CashAndCashEquivalentsAtCarryingValue"],["longTermDebt","LongTermDebt"],["longTermDebtNoncurrent","LongTermDebtNoncurrent"],
   ["longTermDebtCurrent","LongTermDebtCurrent"],["shortTermBorrowings","ShortTermBorrowings"]] as const){
   const v=pick(b[tag]?.get(cik));if(v!==null)row[field]=v;
  }
  const d=frames.dividends,q=frames.quarter;
  if(d){
   row.dividendsPerShare=pick(d.CommonStockDividendsPerShareDeclared?.get(cik),d.CommonStockDividendsPerShareCashPaid?.get(cik));
   row.dividendsPaid=pick(d.PaymentsOfDividendsCommonStock?.get(cik),d.PaymentsOfDividends?.get(cik));
  }
  if(q){
   row.quarterRevenue=pick(q.current.Revenues?.get(cik),q.current.RevenueFromContractWithCustomerExcludingAssessedTax?.get(cik));
   row.quarterRevenuePrior=pick(q.prior.Revenues?.get(cik),q.prior.RevenueFromContractWithCustomerExcludingAssessedTax?.get(cik));
   row.quarterNetIncome=pick(q.current.NetIncomeLoss?.get(cik));row.quarterNetIncomePrior=pick(q.prior.NetIncomeLoss?.get(cik));
  }
  const l=frames.lifecycle;
  if(l){
   const rev=(i:number)=>i===0?row.revenue:i===1?row.revenuePrior:pick(l.revenue[i]?.Revenues?.get(cik),l.revenue[i]?.RevenueFromContractWithCustomerExcludingAssessedTax?.get(cik));
   const at=(m:Record<number,Frame|null>,i:number,fallback?:number|null)=>i===0&&fallback!==undefined?fallback:pick(m[i]?.get(cik));
   const div=(i:number)=>i===0?row.dividendsPaid??null:pick(l.dividends[i]?.common?.get(cik),l.dividends[i]?.all?.get(cik));
   const years={revenue:[0,1,2,3].map(rev),operatingIncome:[0,1,2,3].map(i=>at(l.operatingIncome,i)),
    operatingCashFlow:[0,1,2].map(i=>at(l.operatingCashFlow,i,row.operatingCashFlow)),capex:[0,1,2].map(i=>at(l.capex,i,row.capex)),
    dividendsPaid:[0,1,2].map(div),buybacks:[0,1,2].map(i=>at(l.buybacks,i)),acquisitions:[0,1,2].map(i=>at(l.acquisitions,i))};
   if(Object.values(years).some(list=>list.some(v=>v!==null)))row.years=years;
  }
  if(Object.values(row).some(v=>v!==null&&v!==undefined)){if(otherClass)row.otherClass=true;row.cik=String(cik).padStart(10,"0");out[ticker]=row;}
 }
 return out;
}

const round=(n:number,places=2)=>{const f=10**places;return Math.round(n*f)/f;};
const ratio=(a:number|null,b:number|null,scale=1)=>a!==null&&b!==null&&b>0?round(a/b*scale):null;
/** A yield above this is almost always a special payout, a split after the filing or a unit slip. */
export const MAX_DIVIDEND_YIELD=40;
/** Earnings above the whole market value (P/E under 1) is almost always a unit slip or a mismatched share count. */
export const MIN_PE=1;
const growth=(now:number|null|undefined,before:number|null|undefined)=>now!=null&&before!=null&&before>0?round((now/before-1)*100):null;
/** SEC share counts are in ordinary shares. A depositary receipt, preferred share, note or unit trades at a price for
 * something else, so multiplying the two gives a nonsense company size (Nomura once showed as $24,755 trillion). */
/** Foreign companies whose US listing is a receipt for several shares although its listed name does not say so. */
const unnamedReceipts=/^(HDFC Bank|ICICI Bank|Infosys|Wipro|Mitsubishi UFJ|Sumitomo Mitsui|Mizuho|Toyota Motor|Honda Motor|Sony Group|Taiwan Semiconductor)\b/i;
export const pricedPerShare=(name:string)=>!unnamedReceipts.test(name)&&!/depositary|\bAD[RS]s?\b|preferred|\bnotes?\b|\bdebentures?\b|\bunits?\b|\bwarrants?\b|\brights?\b/i.test(name);
/** Share counts filed in the wrong unit show up as a size far beyond both the assets and the equity of the company. */
const implausible=(cap:number,f:SecFundamentals)=>f.assets!==null&&f.assets>0&&cap/f.assets>40&&f.equity!==null&&f.equity>0&&cap/f.equity>300;
/** Derive margins, growth and valuation. A multiple is only shown when its base is positive:
 * a P/E on a loss or a ratio on negative equity is not meaningful, so it stays unavailable. */
/** Profit over the last four reported quarters, from the nightly SEC quality file. Only a quarterly figure (asOf like CY2026Q3) counts. */
export type TrailingProfit={netIncomeTtm:number|null;asOf:string|null}|undefined|null;
const trailing=(t:TrailingProfit)=>t&&t.netIncomeTtm!==null&&Number.isFinite(t.netIncomeTtm)&&/^CY\d{4}Q[1-4]$/.test(t.asOf??"")?{profit:t.netIncomeTtm,asOf:t.asOf!}:null;
/** Lifecycle phase from the weekly frames. A cash-return item missing in all three years is taken as
 * never reported (zero); missing in only some years it stays unknown (spec: "never reported"). */
export function screenLifecycle(f:SecFundamentals,fiscalYear:string,sic:string|null):ScreenFundamentals["lifecycle"]{
 const y=f.years;if(!y)return undefined;
 const year=Number(fiscalYear.replace(/^CY/,""));if(!Number.isFinite(year))return undefined;
 const series=(values:(number|null)[])=>values.every(v=>v===null)?values.map(()=>0):values.map(v=>v===null?null:Math.abs(v));
 const div=series(y.dividendsPaid),buy=series(y.buybacks),acq=series(y.acquisitions);
 // Stop at the first year with neither revenue nor operating income: the chain must be consecutive.
 const years:PhaseYear[]=[];
 for(let i=0;i<4;i++){
  if(y.revenue[i]==null&&y.operatingIncome[i]==null)break;
  years.push({end:"CY"+(year-i),revenue:y.revenue[i]??null,operatingIncome:y.operatingIncome[i]??null,operatingCashFlow:y.operatingCashFlow[i]??null,capex:y.capex[i]??null,
   dividends:i<3?div[i]:null,buybacks:i<3?buy[i]:null,acquisitions:i<3?acq[i]:null});
 }
 if(!years.length)return undefined;
 const r=classifyLifecycle({years,sic,entityType:null}),m=r.metrics,one=(v:number|null)=>v===null?null:round(v,1);
 return {status:r.status,phase:r.phase,rank:r.phase?PHASE_ORDER.indexOf(r.phase)+1:null,confidence:r.confidence,reason:r.reason,growth:one(m.growth),margin:one(m.marginMedian),marginTrend:one(m.marginTrend),cashReturn:one(m.cashReturn)};
}
export function screenFundamentals(f:SecFundamentals|undefined,fiscalYear:string,filedPrice:number|null,quarter:string|null=null,name="",ttm:TrailingProfit=null,sic:string|null=null):ScreenFundamentals|undefined{
 if(!f)return undefined;
 // Free cash flow needs both parts: a missing capital-spending fact is not zero.
 const fcf=f.operatingCashFlow!==null&&f.capex!==null?f.operatingCashFlow-f.capex:null;
 // A depositary receipt, preferred share or second class has its own price, so its close times the filer's share count is not a market value.
 const price=pricedPerShare(name)?filedPrice:null;
 const size=!f.otherClass&&price!==null&&price>0&&f.dilutedShares!==null&&f.dilutedShares>0?Math.round(price*f.dilutedShares):null;
 const cap=size!==null&&implausible(size,f)?null:size;
 const positive=(n:number|null)=>n!==null&&n>0?n:null;
 // Price for profit uses the last four quarters when we have them: a yearly filing can be a year old for a fast grower.
 const recent=trailing(ttm),pe=ratio(cap,positive(recent?recent.profit:f.netIncome));
 return {
  fiscalYear,revenue:f.revenue,netIncome:f.netIncome,freeCashFlow:fcf,
  revenueGrowth:f.revenue!==null&&f.revenuePrior!==null&&f.revenuePrior>0?round((f.revenue/f.revenuePrior-1)*100):null,
  netMargin:f.netIncome!==null?ratio(f.netIncome,positive(f.revenue),100):null,
  fcfMargin:fcf!==null?ratio(fcf,positive(f.revenue),100):null,
  roe:f.netIncome!==null?ratio(f.netIncome,positive(f.equity),100):null,
  liabilitiesToEquity:ratio(f.liabilities,positive(f.equity)),
  currentRatio:ratio(f.currentAssets,positive(f.currentLiabilities)),
  marketCap:cap,pe:pe!==null&&pe>=MIN_PE?pe:null,ps:ratio(cap,positive(f.revenue)),pfcf:ratio(cap,positive(fcf)),
  dividendYield:f.otherClass?null:dividendYield(f.dividendsPerShare,price),
  // Payout only against a profit: dividends over a loss is not a ratio anyone can use.
  payoutRatio:f.dividendsPaid!=null&&f.dividendsPaid>0?ratio(f.dividendsPaid,positive(f.netIncome),100):null,
  quarter:f.quarterRevenue!=null||f.quarterNetIncome!=null?quarter:null,
  quarterRevenue:f.quarterRevenue??null,quarterRevenueGrowth:growth(f.quarterRevenue,f.quarterRevenuePrior),
  quarterNetIncome:f.quarterNetIncome??null,quarterEarningsGrowth:growth(f.quarterNetIncome,f.quarterNetIncomePrior),
  ...(recent?{peBasis:"last 4 quarters to "+recent.asOf}:{}),
  ...(f.years?{lifecycle:screenLifecycle(f,fiscalYear,sic)}:{}),
 };
}
function dividendYield(perShare:number|null|undefined,price:number|null){
 if(perShare==null||perShare<=0||price===null||price<=0)return null;
 const y=round(perShare/price*100);
 return y<=MAX_DIVIDEND_YIELD?y:null;
}

const FRAMES="https://data.sec.gov/api/xbrl/frames/us-gaap/";
/** A frame with fewer filers than this is treated as not yet filed. */
export const MIN_FILERS=1500;
export async function fetchSecFundamentals(agent:string,fetcher:typeof fetch,now:Date,sleep:(ms:number)=>Promise<void>):Promise<SecFundamentalsFile>{
 let lastStatus=0;
 const get=async(url:string)=>{await sleep(150);const r=await fetcher(url,{headers:{"User-Agent":agent,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(20000)});
  if(!r.ok){await r.body?.cancel().catch(()=>{});lastStatus=r.status;return null;}return r.json() as Promise<unknown>;};
 const frame=async(tag:string,period:string,unit="USD")=>parseFrame(await get(`${FRAMES}${tag}/${unit}/${period}.json`));
 const tickers=parseTickers(await get("https://www.sec.gov/files/company_tickers.json"));
 if(Object.keys(tickers).length<1000)throw Error("SEC ticker list download failed"+(lastStatus?", HTTP "+lastStatus:""));
 // Early in the year the newest annual frames are still thin: fall back one year.
 let year=fundamentalYear(now),revenues=await frame("Revenues","CY"+year);
 if(!revenues||revenues.size<MIN_FILERS/2){year--;revenues=await frame("Revenues","CY"+year);}
 if(!revenues||revenues.size<MIN_FILERS/2)throw Error("SEC revenue figures download failed"+(lastStatus?", HTTP "+lastStatus:""));
 const frames:FundamentalFrames={year,current:{Revenues:revenues},prior:{},balance:{}};
 for(const tag of duration.slice(1))frames.current[tag]=await frame(tag,"CY"+year);
 frames.current.WeightedAverageNumberOfDilutedSharesOutstanding=await frame("WeightedAverageNumberOfDilutedSharesOutstanding","CY"+year,"shares");
 for(const tag of ["Revenues","RevenueFromContractWithCustomerExcludingAssessedTax"] as const)frames.prior[tag]=await frame(tag,"CY"+(year-1));
 for(const tag of instant)frames.balance[tag]=await frame(tag,`CY${year}Q4I`);
 if(!frames.current.NetIncomeLoss||frames.current.NetIncomeLoss.size<MIN_FILERS)throw Error("SEC profit figures download incomplete"+(lastStatus?", HTTP "+lastStatus:""));
 // Optional extras: a missing frame leaves those columns blank, it never fails the file.
 for(const tag of fallbackDuration)frames.current[tag]=await frame(tag,"CY"+year,tag.startsWith("Weighted")?"shares":"USD");
 for(const tag of debtInstant)frames.balance[tag]=await frame(tag,`CY${year}Q4I`);
 frames.dividends={};
 for(const [tag,unit] of dividendTags)frames.dividends[tag]=await frame(tag,"CY"+year,unit);
 let latest=latestQuarter(now),income=await frame("NetIncomeLoss",quarterPeriod(latest));
 // Few companies file a separate fourth-quarter figure, so a thin quarter falls back one.
 if(!income||income.size<MIN_FILERS){latest=previousQuarter(latest);income=await frame("NetIncomeLoss",quarterPeriod(latest));}
 if(income&&income.size>=MIN_FILERS){
  const before=quarterPeriod({year:latest.year-1,q:latest.q}),period=quarterPeriod(latest);
  frames.quarter={period,current:{NetIncomeLoss:income},prior:{NetIncomeLoss:await frame("NetIncomeLoss",before)}};
  for(const tag of ["Revenues","RevenueFromContractWithCustomerExcludingAssessedTax"] as const){
   frames.quarter.current[tag]=await frame(tag,period);frames.quarter.prior[tag]=await frame(tag,before);
  }
 }
 // Lifecycle phase inputs (24 more requests): revenue for years t-2 and t-3, operating income for 4 years,
 // and cash flow, capital spending, dividends, buybacks and acquisitions for the two or three years the file lacks.
 const l:LifecycleFrames={revenue:{},operatingIncome:{},operatingCashFlow:{},capex:{},dividends:{},buybacks:{},acquisitions:{}};
 for(const i of [2,3])for(const tag of ["Revenues","RevenueFromContractWithCustomerExcludingAssessedTax"] as const)(l.revenue[i]??={})[tag]=await frame(tag,"CY"+(year-i));
 for(const i of [0,1,2,3])l.operatingIncome[i]=await frame("OperatingIncomeLoss","CY"+(year-i));
 for(const i of [1,2]){
  l.operatingCashFlow[i]=await frame("NetCashProvidedByUsedInOperatingActivities","CY"+(year-i));
  const property=await frame("PaymentsToAcquirePropertyPlantAndEquipment","CY"+(year-i)),productive=await frame("PaymentsToAcquireProductiveAssets","CY"+(year-i));
  // Property and equipment first; "productive assets" fills only filers without it.
  l.capex[i]=property||productive?new Map([...(productive??[]),...(property??[])]):null;
  l.dividends[i]={common:await frame("PaymentsOfDividendsCommonStock","CY"+(year-i)),all:await frame("PaymentsOfDividends","CY"+(year-i))};
 }
 for(const i of [0,1,2]){
  l.buybacks[i]=await frame("PaymentsForRepurchaseOfCommonStock","CY"+(year-i));
  l.acquisitions[i]=await frame("PaymentsToAcquireBusinessesNetOfCashAcquired","CY"+(year-i));
 }
 // A thin operating-income frame means the lifecycle inputs are not ready; leave the phase out rather than mislabel.
 if((l.operatingIncome[0]?.size??0)>=MIN_FILERS/2)frames.lifecycle=l;
 const quarter=frames.quarter?.period;
 return {version:1,fetchedAt:now.toISOString(),fiscalYear:"CY"+year,balanceSheet:`CY${year}Q4I`,...(quarter?{quarter}:{}),
  source:`SEC EDGAR XBRL frames: calendar ${year} annual facts, balance sheet at the end of ${year}${quarter?`, latest quarter ${quarter} against a year earlier`:""}; market cap = completed close × diluted weighted-average shares`,
  byTicker:buildFundamentals(tickers,frames)};
}
