import {healthDataAuthorized} from "../../../../lib/health-auth";
import {privateEnabled} from "../../../../lib/private-session";
import {getAlpacaSnapshots} from "../../../../lib/market/alpaca";
import {getOverviewHistory} from "../../../../lib/market/overview-history.server";
import {readListingPage} from "../../../../lib/market/listing-snapshot.server";
import {lastCompletedSipSession} from "../../../../lib/studio/market-session";
import {runPriceCrossCheck} from "../../../../lib/market/price-crosscheck.server";
import {backgroundJobsHealthy,exchangeRateFresh,secFiguresFresh} from "../../../../lib/data-freshness.server";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const symbol="NVDA";
const positive=(n:unknown)=>typeof n==="number"&&Number.isFinite(n)&&n>0;
const observed=(date:unknown)=>typeof date==="string"&&Number.isFinite(Date.parse(date))&&Date.parse(date)<=Date.now();
const checkNames=["quote","chart","listingSearch","priceAgreement","backgroundJobs","secFigures","exchangeRate"] as const;
type CheckName=typeof checkNames[number];

/** Keep the existing five-second allowance for the optional second-source check.
 * Clear the timer when it finishes early; do not change the provider work or verdict. */
async function priceAgreement(onDeadline:()=>void):Promise<boolean>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  return await Promise.race([
   runPriceCrossCheck().then(r=>r.mismatches.length===0),
   new Promise<boolean>(resolve=>{timer=setTimeout(()=>{onDeadline();resolve(true);},5000);}),
  ]);
 }finally{if(timer!==undefined)clearTimeout(timer);}
}
export async function GET(request:Request){
 if(!privateEnabled()||!healthDataAuthorized(request))return Response.json({status:"unauthorized"},{status:401,headers});
 // Fixed, bounded real provider reads. Never send quote prices, candles, or catalog rows to the health token.
 const session=lastCompletedSipSession(new Date());
 const durations:Partial<Record<CheckName,number>>={};
 let agreementDeadline=false;
 const measured=async(name:CheckName,operation:()=>Promise<boolean>)=>{
  const started=performance.now();
  try{return await operation();}
  finally{durations[name]=Math.max(0,Math.round(performance.now()-started));}
 };
 const checks=await Promise.allSettled([
  measured("quote",async()=>{const q=(await getAlpacaSnapshots([symbol],undefined,{forceProvider:true}))[symbol];return !!q&&q.symbol===symbol&&positive(q.price)&&observed(q.asOf);}),
  measured("chart",async()=>{if(!session)return false;const chart=await getOverviewHistory(symbol,"intraday",session);return chart.status==="ok"&&chart.symbol===symbol&&chart.session===session&&chart.bars.some(b=>positive(b.close)&&observed(b.timestamp));}),
  measured("listingSearch",async()=>{const page=await readListingPage(symbol,1);return !!page&&page.session===session&&page.rows.some(r=>r.symbol===symbol&&r.session?.date===session&&positive(r.session.close));}),
  // Fails only when a second source disagrees; off, waiting or too slow (5s, inside the probe's 10s deadline) passes.
  measured("priceAgreement",()=>priceAgreement(()=>{agreementDeadline=true;})),
  measured("backgroundJobs",()=>backgroundJobsHealthy()),
  measured("secFigures",()=>secFiguresFresh()),
  measured("exchangeRate",()=>exchangeRateFresh()),
 ]);
 const passed=(idx:number)=>checks[idx].status==="fulfilled"&&checks[idx].value===true;
 const result={quote:passed(0),chart:passed(1),listingSearch:passed(2),priceAgreement:passed(3),backgroundJobs:passed(4),secFigures:passed(5),exchangeRate:passed(6)};
 const ok=Object.values(result).every(Boolean);
 // Fixed metric names and elapsed milliseconds only; no quotes, credentials,
 // provider payloads or private data. Unauthorized requests never get timings.
 const timing=checkNames.map(name=>name+";dur="+durations[name]+(name==="priceAgreement"&&agreementDeadline?';desc="deadline"':"")).join(", ");
 return Response.json({status:ok?"ok":"unavailable",checks:result},{status:ok?200:503,headers:{...headers,"Server-Timing":timing}});
}
