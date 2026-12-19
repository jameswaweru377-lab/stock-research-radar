/** Profitability and revenue growth for every SEC filer from a handful of official "frames"
 * requests (one request returns one fact for all companies for one calendar quarter).
 * SEC Fair Access: descriptive User-Agent with contact, ≤ 8 requests/second, cached weekly. */
import type {MomentumQuality} from "./momentum-leaders";

export type SecQualityFile={version:4;fetchedAt:string;quarters:string[];source:string;byTicker:Record<string,MomentumQuality>};

export function recentQuarters(now:Date,count=8){
 // A quarter is only worth asking for once most 10-Qs are in: 45+ days after it ends.
 const out:string[]=[];const d=new Date(now.valueOf()-45*86400000);let y=d.getUTCFullYear(),q=Math.floor(d.getUTCMonth()/3);
 if(q===0){y--;q=4;}
 for(let i=0;i<count;i++){out.push(`CY${y}Q${q}`);q--;if(q===0){q=4;y--;}}
 return out;
}

type Frame=Map<number,number>;
export function parseFrame(raw:unknown):Frame|null{
 const data=(raw as {data?:unknown})?.data;if(!Array.isArray(data))return null;
 const m:Frame=new Map();for(const row of data as {cik?:unknown;val?:unknown}[]){if(typeof row?.cik==="number"&&typeof row.val==="number"&&Number.isFinite(row.val))m.set(row.cik,row.val);}
 return m;
}

/** Each company's fact end date (epoch ms) in a frame, so an annual report can be matched to the quarter it closes. */
export function parseFrameEnds(raw:unknown):Frame|null{
 const data=(raw as {data?:unknown})?.data;if(!Array.isArray(data))return null;
 const m:Frame=new Map();for(const row of data as {cik?:unknown;end?:unknown}[]){const end=typeof row?.end==="string"?Date.parse(row.end+"T00:00:00Z"):NaN;if(typeof row?.cik==="number"&&Number.isFinite(end))m.set(row.cik,end);}
 return m;
}
const quarterEnd=(q:string)=>{const m=/^CY(\d{4})Q([1-4])$/.exec(q);return m?Date.UTC(Number(m[1]),Number(m[2])*3,0):NaN;};
const quarterBefore=(q:string,n:number)=>{const m=/^CY(\d{4})Q([1-4])$/.exec(q)!;let y=Number(m[1]),k=Number(m[2])-n;while(k<1){k+=4;y--;}return `CY${y}Q${k}`;};

/** quarters newest first; frames[tag][quarter] (missing or too small = incomplete).
 * Companies report the 4th quarter inside their annual 10-K, so the quarterly Q4 frame is mostly empty.
 * Q4 is therefore derived per company as annual (frames["NetIncomeLoss:annual"]["CY2025"]) minus Q1–Q3.
 * The same goes for a company whose year ends in another month (Micron in August, Oracle in May): its missing quarter is
 * the annual report that ends with that quarter (matched by end date, frames["NetIncomeLoss:annualEnd"]) minus the three quarters before.
 * If 4 quarters still cannot be added up, the latest full calendar year is used instead (asOf "CY2025"). */
export function buildQuality(tickers:Record<string,number>,quarters:string[],frames:Record<string,Record<string,Frame|null>>,minCompanies=1500):{byTicker:Record<string,MomentumQuality>;used:string[]}{
 const complete=(f:Frame|null|undefined)=>!!f&&f.size>=minCompanies;
 const ni=frames.NetIncomeLoss??{},annual=frames["NetIncomeLoss:annual"]??{},start=quarters.findIndex(q=>complete(ni[q]));
 const used=start<0?[]:quarters.slice(start,start+4);
 // The same four quarters a year earlier, for profit growth (needs 8 quarters from the first complete one).
 const prior=start<0?[]:quarters.slice(start+4,start+8);
 const ends=frames["NetIncomeLoss:annualEnd"]??{};
 const quarterValue=(cik:number,q:string):number|undefined=>{
  const direct=ni[q]?.get(cik);if(direct!==undefined)return direct;
  // Any year end: an annual report ending within about six weeks of this quarter's end, minus the three quarters before it.
  const end=quarterEnd(q);
  for(const y of Object.keys(annual)){
   const total=annual[y]?.get(cik),at=ends[y]?.get(cik);
   if(total===undefined||at===undefined||!Number.isFinite(end)||Math.abs(at-end)>46*86400000)continue;
   const parts=[1,2,3].map(n=>ni[quarterBefore(q,n)]?.get(cik));
   if(parts.every(v=>v!==undefined))return total-(parts as number[]).reduce((a,b)=>a+b,0);
  }
  const m=/^CY(\d{4})Q4$/.exec(q);if(!m)return undefined;
  const year=m[1],year_=annual["CY"+year]?.get(cik),parts=[1,2,3].map(n=>ni[`CY${year}Q${n}`]?.get(cik));
  return year_!==undefined&&parts.every(v=>v!==undefined)?year_-(parts as number[]).reduce((a,b)=>a+b,0):undefined;
 };
 const years=Object.keys(annual).filter(y=>complete(annual[y])).sort().reverse();
 const revFor=(cik:number,q:string)=>frames.Revenues?.[q]?.get(cik)??frames.RevenueFromContractWithCustomerExcludingAssessedTax?.[q]?.get(cik)??null;
 const latestRevQ=quarters.find(q=>complete(frames.Revenues?.[q])||complete(frames.RevenueFromContractWithCustomerExcludingAssessedTax?.[q]));
 const yearAgo=latestRevQ?quarters[quarters.indexOf(latestRevQ)+4]:undefined;
 const byTicker:Record<string,MomentumQuality>={};
 for(const [ticker,cik] of Object.entries(tickers)){
  const vals=used.length===4?used.map(q=>quarterValue(cik,q)):[];
  let ttm=vals.length===4&&vals.every(v=>v!==undefined)?vals.reduce((s,v)=>s+(v as number),0):null,asOf:string|null=ttm===null?null:used[0],prev:number|null=null;
  if(ttm!==null){const earlier=prior.length===4?prior.map(q=>quarterValue(cik,q)):[];if(earlier.length===4&&earlier.every(v=>v!==undefined))prev=earlier.reduce((s,v)=>s+(v as number),0);}
  if(ttm===null){const y=years.find(y=>annual[y]?.get(cik)!==undefined);if(y){ttm=annual[y]!.get(cik)!;asOf=y;prev=annual["CY"+(Number(y.slice(2))-1)]?.get(cik)??null;}}
  const now=latestRevQ?revFor(cik,latestRevQ):null,before=yearAgo?revFor(cik,yearAgo):null;
  byTicker[ticker]={profitable:ttm===null?null:ttm>0,netIncomeTtm:ttm,revenueGrowth:now!==null&&before!==null&&before>0?now/before-1:null,asOf:asOf??latestRevQ??null,netIncomePrevTtm:prev};
 }
 return {byTicker,used};
}

export function parseTickers(raw:unknown){
 const out:Record<string,number>={};
 if(raw&&typeof raw==="object")for(const row of Object.values(raw as Record<string,{cik_str?:unknown;ticker?:unknown}>)){
  if(typeof row?.cik_str==="number"&&typeof row.ticker==="string")out[row.ticker.toUpperCase().replace("-",".")]=row.cik_str;
 }
 return out;
}

const tags=["NetIncomeLoss","Revenues","RevenueFromContractWithCustomerExcludingAssessedTax"] as const;
export async function fetchSecQuality(agent:string,fetcher:typeof fetch,now:Date,sleep:(ms:number)=>Promise<void>):Promise<SecQualityFile>{
 let lastStatus=0;
 const get=async(url:string)=>{await sleep(150);const r=await fetcher(url,{headers:{"User-Agent":agent,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(20000)});
  if(!r.ok){await r.body?.cancel().catch(()=>{});lastStatus=r.status;return null;}return r.json() as Promise<unknown>;};
 const tickers=parseTickers(await get("https://www.sec.gov/files/company_tickers.json"));
 if(Object.keys(tickers).length<1000)throw Error("SEC ticker list download failed"+(lastStatus?", HTTP "+lastStatus:""));
 const quarters=recentQuarters(now,9),frames:Record<string,Record<string,Frame|null>>={};
 for(const tag of tags){frames[tag]={};for(const q of quarters)frames[tag][q]=parseFrame(await get(`https://data.sec.gov/api/xbrl/frames/us-gaap/${tag}/USD/${q}.json`));}
 // Annual net income, with each report's end date, for every calendar year in range: a missing quarter is the
 // annual report that ends with it minus the three quarters before (Q4 for most companies, other quarters for other year ends).
 frames["NetIncomeLoss:annual"]={};frames["NetIncomeLoss:annualEnd"]={};
 for(const y of [...new Set(quarters.map(q=>q.slice(0,6)))]){const raw=await get(`https://data.sec.gov/api/xbrl/frames/us-gaap/NetIncomeLoss/USD/${y}.json`);frames["NetIncomeLoss:annual"][y]=parseFrame(raw);frames["NetIncomeLoss:annualEnd"][y]=parseFrameEnds(raw);}
 const {byTicker,used}=buildQuality(tickers,quarters,frames);
 if(!used.length)throw Error("SEC profit figures download failed"+(lastStatus?", HTTP "+lastStatus:""));
 return {version:4,fetchedAt:now.toISOString(),quarters:used,source:"SEC EDGAR XBRL frames (NetIncomeLoss, Revenues); profit = last 4 quarters (the quarter inside each annual report derived from it), else last full year; profit growth against the same span a year earlier",byTicker};
}
