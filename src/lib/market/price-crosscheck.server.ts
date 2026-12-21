import {archiveBucket} from "../studio/score-archive-r2";
import {fetchFinnhubCategory,finnhubEvidenceEnabled} from "../studio/finnhub-evidence-server";
import {lastCompletedSipSession,marketSessionOpen} from "../studio/market-session";
import {readListingPage} from "./listing-snapshot.server";
import {comparePreviousClose,crossCheckSource,crossCheckSymbols,validPriceCheckFile,type OtherQuote,type PriceCheck,type PriceCheckFile} from "./price-crosscheck";

export const priceCheckKey="status/price-crosscheck.json";
type Bucket={get(key:string):Promise<{text():Promise<string>}|null>;put(key:string,value:string):Promise<unknown>};
export type PriceCheckDeps={
 now?:Date;enabled?:boolean;bucket?:Bucket;
 readClose?:(symbol:string,session:string)=>Promise<number|null>;
 readQuote?:(symbol:string)=>Promise<OtherQuote|null>;
};
export type PriceCheckState={state:"off"|"waiting"|"checked";mismatches:PriceCheck[]};

async function siteClose(symbol:string,session:string):Promise<number|null>{
 const page=await readListingPage(symbol,1);
 const row=page?.session===session?page.rows.find(r=>r.symbol===symbol&&r.session?.date===session):undefined;
 return row?.session?.close??null;
}
async function finnhubQuote(symbol:string):Promise<OtherQuote|null>{
 const result=await fetchFinnhubCategory("quote",symbol);
 if(result.status!=="ok"&&result.status!=="stale")return null;
 const value=result.rows[0]?.fields.find(f=>f.label==="Previous close")?.value;
 return {previousClose:typeof value==="number"?value:null,asOf:result.asOf};
}
async function readStored(bucket:Bucket,session:string):Promise<PriceCheckFile|null>{
 try{const value=JSON.parse(await (await bucket.get(priceCheckKey))?.text()??"null");return validPriceCheckFile(value)&&value.session===session?value:null;}
 catch{return null;}
}

/** At most one Finnhub quote per symbol per session: done checks are saved in R2 and only unchecked symbols are
 * retried, and only while the market is open (when Finnhub's previous close is the session the site last completed).
 * With Finnhub evidence off, nothing is requested. */
export async function runPriceCrossCheck({now=new Date(),enabled=finnhubEvidenceEnabled(),bucket=archiveBucket(),readClose=siteClose,readQuote=finnhubQuote}:PriceCheckDeps={}):Promise<PriceCheckState>{
 if(!enabled||!bucket)return {state:"off",mismatches:[]};
 const session=lastCompletedSipSession(now);
 if(!session)return {state:"waiting",mismatches:[]};
 const stored=await readStored(bucket,session);
 const done=new Map((stored?.checks??[]).filter(c=>c.status!=="unchecked").map(c=>[c.symbol,c]));
 const pending=crossCheckSymbols.filter(s=>!done.has(s));
 let checks=stored?.checks??[];
 if(pending.length&&marketSessionOpen(now)){
  const fresh=await Promise.all(pending.map(async symbol=>{
   const [close,quote]=await Promise.all([readClose(symbol,session).catch(()=>null),readQuote(symbol).catch(()=>null)]);
   return comparePreviousClose(symbol,session,close,quote);
  }));
  checks=crossCheckSymbols.map(s=>done.get(s)??fresh.find(c=>c.symbol===s)!);
  const file:PriceCheckFile={version:1,session,checkedAt:now.toISOString(),source:crossCheckSource,checks};
  await bucket.put(priceCheckKey,JSON.stringify(file)).catch(()=>undefined);
 }
 if(!checks.length)return {state:"waiting",mismatches:[]};
 return {state:"checked",mismatches:checks.filter(c=>c.status==="mismatch")};
}
