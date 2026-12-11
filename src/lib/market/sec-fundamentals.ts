/** Market-wide company fundamentals from the SEC's official XBRL "frames" API.
 * One frames request returns one reported fact for every filer in one calendar period,
 * so about fourteen requests cover thousands of listed companies. Facts are reported
 * accounting values, not quotes; valuation multiples combine them with the completed
 * session close and are labelled as estimates.
 * SEC Fair Access: descriptive User-Agent with contact, sequential requests, cached weekly. */
import {parseFrame,parseTickers} from "./sec-quality";

export type SecFundamentals={
 revenue:number|null;revenuePrior:number|null;netIncome:number|null;
 operatingCashFlow:number|null;capex:number|null;dilutedShares:number|null;
 assets:number|null;liabilities:number|null;equity:number|null;
 currentAssets:number|null;currentLiabilities:number|null;
};
export type SecFundamentalsFile={version:1;fetchedAt:string;fiscalYear:string;balanceSheet:string;source:string;byTicker:Record<string,SecFundamentals>;
 /** Weekly data check (sec-data-check.ts); absent in files written before it existed. */
 checks?:Record<string,import("./sec-data-check").DataCheck>};
/** Values shown in the screener. Percentages are percentage points. */
export type ScreenFundamentals={
 fiscalYear:string;revenue:number|null;netIncome:number|null;freeCashFlow:number|null;
 revenueGrowth:number|null;netMargin:number|null;fcfMargin:number|null;roe:number|null;
 liabilitiesToEquity:number|null;currentRatio:number|null;
 marketCap:number|null;pe:number|null;ps:number|null;pfcf:number|null;
};

type Frame=Map<number,number>;
const DAY=86400000;
/** Latest calendar year whose annual reports are mostly filed (10-Ks are due within 60 to 90 days). */
export function fundamentalYear(now:Date){return new Date(now.valueOf()-105*DAY).getUTCFullYear()-1;}

const duration=["Revenues","RevenueFromContractWithCustomerExcludingAssessedTax","NetIncomeLoss","NetCashProvidedByUsedInOperatingActivities","PaymentsToAcquirePropertyPlantAndEquipment"] as const;
const instant=["Assets","Liabilities","StockholdersEquity","AssetsCurrent","LiabilitiesCurrent"] as const;
export type FundamentalFrames={year:number;current:Partial<Record<typeof duration[number]|"WeightedAverageNumberOfDilutedSharesOutstanding",Frame|null>>;prior:Partial<Record<"Revenues"|"RevenueFromContractWithCustomerExcludingAssessedTax",Frame|null>>;balance:Partial<Record<typeof instant[number],Frame|null>>};

const pick=(...values:(number|undefined)[])=>{for(const v of values)if(v!==undefined&&Number.isFinite(v))return v;return null;};
/** Join frames to tickers. Revenue uses the general tag first, then the ASC 606 tag. */
export function buildFundamentals(tickers:Record<string,number>,frames:FundamentalFrames):Record<string,SecFundamentals>{
 const {current:c,prior:p,balance:b}=frames,out:Record<string,SecFundamentals>={};
 for(const [ticker,cik] of Object.entries(tickers)){
  const row:SecFundamentals={
   revenue:pick(c.Revenues?.get(cik),c.RevenueFromContractWithCustomerExcludingAssessedTax?.get(cik)),
   revenuePrior:pick(p.Revenues?.get(cik),p.RevenueFromContractWithCustomerExcludingAssessedTax?.get(cik)),
   netIncome:pick(c.NetIncomeLoss?.get(cik)),operatingCashFlow:pick(c.NetCashProvidedByUsedInOperatingActivities?.get(cik)),
   capex:pick(c.PaymentsToAcquirePropertyPlantAndEquipment?.get(cik)),dilutedShares:pick(c.WeightedAverageNumberOfDilutedSharesOutstanding?.get(cik)),
   assets:pick(b.Assets?.get(cik)),liabilities:pick(b.Liabilities?.get(cik)),equity:pick(b.StockholdersEquity?.get(cik)),
   currentAssets:pick(b.AssetsCurrent?.get(cik)),currentLiabilities:pick(b.LiabilitiesCurrent?.get(cik)),
  };
  if(Object.values(row).some(v=>v!==null))out[ticker]=row;
 }
 return out;
}

const round=(n:number,places=2)=>{const f=10**places;return Math.round(n*f)/f;};
const ratio=(a:number|null,b:number|null,scale=1)=>a!==null&&b!==null&&b>0?round(a/b*scale):null;
/** Derive margins, growth and valuation. A multiple is only shown when its base is positive:
 * a P/E on a loss or a ratio on negative equity is not meaningful, so it stays unavailable. */
export function screenFundamentals(f:SecFundamentals|undefined,fiscalYear:string,price:number|null):ScreenFundamentals|undefined{
 if(!f)return undefined;
 // Free cash flow needs both parts: a missing capital-spending fact is not zero.
 const fcf=f.operatingCashFlow!==null&&f.capex!==null?f.operatingCashFlow-f.capex:null;
 const cap=price!==null&&price>0&&f.dilutedShares!==null&&f.dilutedShares>0?Math.round(price*f.dilutedShares):null;
 const positive=(n:number|null)=>n!==null&&n>0?n:null;
 return {
  fiscalYear,revenue:f.revenue,netIncome:f.netIncome,freeCashFlow:fcf,
  revenueGrowth:f.revenue!==null&&f.revenuePrior!==null&&f.revenuePrior>0?round((f.revenue/f.revenuePrior-1)*100):null,
  netMargin:f.netIncome!==null?ratio(f.netIncome,positive(f.revenue),100):null,
  fcfMargin:fcf!==null?ratio(fcf,positive(f.revenue),100):null,
  roe:f.netIncome!==null?ratio(f.netIncome,positive(f.equity),100):null,
  liabilitiesToEquity:ratio(f.liabilities,positive(f.equity)),
  currentRatio:ratio(f.currentAssets,positive(f.currentLiabilities)),
  marketCap:cap,pe:ratio(cap,positive(f.netIncome)),ps:ratio(cap,positive(f.revenue)),pfcf:ratio(cap,positive(fcf)),
 };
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
 return {version:1,fetchedAt:now.toISOString(),fiscalYear:"CY"+year,balanceSheet:`CY${year}Q4I`,
  source:`SEC EDGAR XBRL frames: calendar ${year} annual facts, balance sheet at the end of ${year}; market cap = completed close × diluted weighted-average shares`,
  byTicker:buildFundamentals(tickers,frames)};
}
