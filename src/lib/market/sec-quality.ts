/** Profitability and revenue growth for every SEC filer from a handful of official "frames"
 * requests (one request returns one fact for all companies for one calendar quarter).
 * SEC Fair Access: descriptive User-Agent with contact, ≤ 8 requests/second, cached weekly. */
import type {MomentumQuality} from "./momentum-leaders";

export type SecQualityFile={version:1;fetchedAt:string;quarters:string[];source:string;byTicker:Record<string,MomentumQuality>};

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

/** quarters newest first; frames[tag][quarter] (missing or too small = incomplete). */
export function buildQuality(tickers:Record<string,number>,quarters:string[],frames:Record<string,Record<string,Frame|null>>,minCompanies=1500):{byTicker:Record<string,MomentumQuality>;used:string[]}{
 const complete=(f:Frame|null|undefined)=>!!f&&f.size>=minCompanies;
 const ni=frames.NetIncomeLoss??{},start=quarters.findIndex(q=>complete(ni[q]));
 const used=start<0?[]:quarters.slice(start,start+4).filter(q=>complete(ni[q]));
 const revFor=(cik:number,q:string)=>frames.Revenues?.[q]?.get(cik)??frames.RevenueFromContractWithCustomerExcludingAssessedTax?.[q]?.get(cik)??null;
 const latestRevQ=quarters.find(q=>complete(frames.Revenues?.[q])||complete(frames.RevenueFromContractWithCustomerExcludingAssessedTax?.[q]));
 const yearAgo=latestRevQ?quarters[quarters.indexOf(latestRevQ)+4]:undefined;
 const byTicker:Record<string,MomentumQuality>={};
 for(const [ticker,cik] of Object.entries(tickers)){
  const vals=used.length===4?used.map(q=>ni[q]!.get(cik)):[];
  const ttm=vals.length===4&&vals.every(v=>v!==undefined)?vals.reduce((s,v)=>s+(v as number),0):null;
  const now=latestRevQ?revFor(cik,latestRevQ):null,before=yearAgo?revFor(cik,yearAgo):null;
  byTicker[ticker]={profitable:ttm===null?null:ttm>0,netIncomeTtm:ttm,revenueGrowth:now!==null&&before!==null&&before>0?now/before-1:null,asOf:used[0]??latestRevQ??null};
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
 const quarters=recentQuarters(now),frames:Record<string,Record<string,Frame|null>>={};
 for(const tag of tags){frames[tag]={};for(const q of quarters)frames[tag][q]=parseFrame(await get(`https://data.sec.gov/api/xbrl/frames/us-gaap/${tag}/USD/${q}.json`));}
 const {byTicker,used}=buildQuality(tickers,quarters,frames);
 if(!used.length)throw Error("SEC profit figures download failed"+(lastStatus?", HTTP "+lastStatus:""));
 return {version:1,fetchedAt:now.toISOString(),quarters:used,source:"SEC EDGAR XBRL frames (NetIncomeLoss, Revenues), quarterly; TTM = last 4 complete calendar quarters",byTicker};
}
