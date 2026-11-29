import {unstable_cache} from "next/cache";
import {researchSymbols} from "../data/seed";
import {getDailyMarketDiscovery} from "./market-discovery";
import {getDailyResearchPool} from "./daily-research.server";
import {assessIntradayRisk,regularSessionExpected,riskWatchSymbols,RISK_SOURCE,type RiskReading,type RiskSignal} from "./intraday-risk";
async function check(symbols:string[]):Promise<RiskReading>{
 const now=new Date();
 const sessionExpected=regularSessionExpected(now);
 const signals:Record<string,RiskSignal>={};
 if(sessionExpected&&process.env.ALPACA_API_KEY&&process.env.ALPACA_API_SECRET){
  // Fetch only completed bars, with a bounded scope and no pagination.
  const end=new Date(Math.floor(now.valueOf()/300000)*300000-1);
  const start=new Date(end.valueOf()-75*60000);
  const groupSize=20;
  for(let i=0;i<symbols.length;i+=groupSize){
   const group=symbols.slice(i,i+groupSize);
   const url=new URL("https://data.alpaca.markets/v2/stocks/bars");
   for(const [k,v] of Object.entries({symbols:group.join(","),timeframe:"5Min",start:start.toISOString(),end:end.toISOString(),feed:"iex",adjustment:"split",limit:"500"}))url.searchParams.set(k,v);
   try{
    const response=await fetch(url,{headers:{"APCA-API-KEY-ID":process.env.ALPACA_API_KEY,"APCA-API-SECRET-KEY":process.env.ALPACA_API_SECRET},cache:"no-store",signal:AbortSignal.timeout(5000)});
    if(!response.ok){if([401,403,429].includes(response.status))break;continue;}
    const payload=await response.json() as {bars?:Record<string,unknown>;next_page_token?:string|null};
    if(payload.next_page_token)continue;
    for(const symbol of group)signals[symbol]=assessIntradayRisk(payload.bars?.[symbol],now);
   }catch{}
  }
 }
 return {source:RISK_SOURCE,checkedAt:new Date().toISOString(),sessionExpected,signals};
}
const cached=unstable_cache(check,["studio-intraday-risk-v2"],{revalidate:60});
let pending:Promise<RiskReading>|undefined;
export async function getIntradayRisk():Promise<RiskReading>{
 if(!pending)pending=(async()=>{
  if(!regularSessionExpected(new Date()))return check([]);
  const [pool,discovery]=await Promise.all([getDailyResearchPool(),getDailyMarketDiscovery()]);
  const symbols=riskWatchSymbols([...researchSymbols,...pool.candidates.map(c=>c.symbol)],discovery.rows);
  return cached(symbols);
 })().finally(()=>{pending=undefined;});
 return pending;
}
