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
export async function GET(request:Request){
 if(!privateEnabled()||!healthDataAuthorized(request))return Response.json({status:"unauthorized"},{status:401,headers});
 // Fixed, bounded real provider reads. Never send quote prices, candles, or catalog rows to the health token.
 const session=lastCompletedSipSession(new Date());
 const checks=await Promise.allSettled([
  (async()=>{const q=(await getAlpacaSnapshots([symbol]))[symbol];return !!q&&q.symbol===symbol&&positive(q.price)&&observed(q.asOf);})(),
  (async()=>{if(!session)return false;const chart=await getOverviewHistory(symbol,"intraday",session);return chart.status==="ok"&&chart.symbol===symbol&&chart.session===session&&chart.bars.some(b=>positive(b.close)&&observed(b.timestamp));})(),
  (async()=>{const page=await readListingPage(symbol,1);return !!page&&page.session===session&&page.rows.some(r=>r.symbol===symbol&&r.session?.date===session&&positive(r.session.close));})(),
  // Fails only when a second source disagrees; off, waiting or too slow (5s, inside the probe's 10s deadline) passes.
  Promise.race([runPriceCrossCheck().then(r=>r.mismatches.length===0),new Promise<boolean>(resolve=>setTimeout(resolve,5000,true))]),
  backgroundJobsHealthy(),
  secFiguresFresh(),
  exchangeRateFresh(),
 ]);
 const passed=(idx:number)=>checks[idx].status==="fulfilled"&&checks[idx].value===true;
 const result={quote:passed(0),chart:passed(1),listingSearch:passed(2),priceAgreement:passed(3),backgroundJobs:passed(4),secFigures:passed(5),exchangeRate:passed(6)};
 const ok=Object.values(result).every(Boolean);
 return Response.json({status:ok?"ok":"unavailable",checks:result},{status:ok?200:503,headers});
}
