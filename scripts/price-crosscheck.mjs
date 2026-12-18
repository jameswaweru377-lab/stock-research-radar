import {pathToFileURL} from "node:url";
// Compares the last completed daily close Alpaca gives us with a second free source (Stooq daily CSV) for a few big, liquid names.
// Two sources agreeing is a sanity check, not proof; a disagreement means look before trusting a number on the site.
export const symbols=["SPY","QQQ","AAPL","MSFT","NVDA","AMZN","GOOGL","META","TSLA","AVGO","JPM","LLY","XOM","WMT","COST","HD","BAC","KO","UNH","V"];
const tolerancePct=0.5;
/** alpaca: {SYM:[{t,c}]}; stooq: {SYM:[{date,close}]}. Each symbol is compared on the newest date both sources have. */
export function comparePrices(alpaca,stooq,tolerance=tolerancePct){
 return Object.keys(alpaca).sort().map(symbol=>{
  const mine=(alpaca[symbol]??[]).map(b=>({date:String(b.t).slice(0,10),close:b.c})),theirs=new Map((stooq[symbol]??[]).map(r=>[r.date,r.close]));
  const match=mine.filter(b=>theirs.has(b.date)&&Number.isFinite(b.close)&&Number.isFinite(theirs.get(b.date))).sort((a,b)=>b.date.localeCompare(a.date))[0];
  if(!match)return {symbol,status:"missing"};
  const other=theirs.get(match.date),diffPct=Math.abs(match.close-other)/other*100;
  return {symbol,date:match.date,alpaca:match.close,stooq:other,diffPct:Math.round(diffPct*1000)/1000,status:diffPct>tolerance?"mismatch":"ok"};
 });
}
export const parseStooq=csv=>csv.trim().split(/\r?\n/).slice(1).map(line=>{const [date,,,,close]=line.split(",");return {date,close:Number(close)};}).filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.date));
export async function runCrossCheck({fetcher=fetch,key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET,now=new Date(),log=console.log,pause=300}={}){
 if(!key||!secret)throw Error("Alpaca keys are not set");
 const start=new Date(now.getTime()-12*86400000).toISOString().slice(0,10);
 const url=new URL("https://data.alpaca.markets/v2/stocks/bars");
 url.search=new URLSearchParams({symbols:symbols.join(","),timeframe:"1Day",start,adjustment:"split",feed:"sip",limit:"1000"}).toString();
 const response=await fetcher(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error("Alpaca answered HTTP "+response.status);
 const alpaca=(await response.json()).bars??{};
 const stooq={};
 for(const symbol of symbols){
  try{const r=await fetcher("https://stooq.com/q/d/l/?s="+symbol.toLowerCase()+".us&i=d",{signal:AbortSignal.timeout(15000)});const text=r.ok?await r.text():"";if(!r.ok||!text.startsWith("Date"))log(JSON.stringify({symbol,stooqStatus:r.status,start:text.slice(0,120)}));stooq[symbol]=r.ok?parseStooq(text):[];}catch(error){log(JSON.stringify({symbol,stooqError:String(error)}));stooq[symbol]=[];}
  await new Promise(done=>setTimeout(done,pause)); // be gentle with a free service
 }
 const results=comparePrices(alpaca,stooq);
 for(const r of results)log(JSON.stringify(r));
 const summary={checked:symbols.length,compared:results.filter(r=>r.status!=="missing").length,mismatched:results.filter(r=>r.status==="mismatch").length,missing:symbols.length-results.filter(r=>r.status!=="missing").length,tolerancePct};
 log(JSON.stringify(summary));return {summary,results};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {summary}=await runCrossCheck();
 // Fail only on a real disagreement; a second source that is simply down is reported as missing, not as a price problem.
 if(summary.mismatched>0)process.exitCode=1;
}
