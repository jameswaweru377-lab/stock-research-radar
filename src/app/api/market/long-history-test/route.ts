import {marketApiFailure} from "../../../../lib/market/api-error";
import {accessCookie,ownerFor,privateEnabled} from "@/lib/private-session";
import {runAiStrategies,runVideoTest} from "../../../../lib/market/ai-strategies";
import history from "../../../../data/long-history.json";
import {archiveBucket} from "../../../../lib/studio/score-archive-r2";
import {loadBars,loadIndex,pageSymbols,storeSource,type HistoryBucket,type HistoryRow} from "../../../../lib/market/history-r2";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const unavailable=(reason:string,status:number)=>Response.json({status:"unavailable",reason},{status,headers});
/** Owner-only. Runs the contest method on the stored Stooq history and returns results only, never prices. */
export async function GET(request:Request){
 const site=request.headers.get("sec-fetch-site");
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none"))return unavailable("Long-history research is not authorized.",403);
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
 try{
  if(!token||!await ownerFor(token))return unavailable("Sign in with the research owner account to run this test.",401);
  const toBars=(rows:readonly HistoryRow[])=>rows.map(r=>({timestamp:String(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:0}));
  const bars=Object.fromEntries(Object.entries(history.bars).map(([symbol,rows])=>[symbol,toBars(rows)]));
  const params=new URL(request.url).searchParams;
  const symbol=params.get("symbol")?.trim().toUpperCase();
  const bucket=archiveBucket() as unknown as HistoryBucket|undefined;
  // The 962-stock store lives in R2; the bundled 25 are the fallback when it cannot be read.
  async function stored(wanted:string[]){
   if(!bucket)return {index:null,found:{} as Record<string,HistoryRow[]>};
   try{const index=await loadIndex(bucket);return {index,found:await loadBars(bucket,index,wanted)};}catch{return {index:null,found:{} as Record<string,HistoryRow[]>};}
  }
  if(params.has("page")){
   const page=Number(params.get("page"));
   const {index}=await stored([]);
   if(!index)return unavailable("The 15-year stock store could not be reached.",503);
   const {pages,total,symbols}=pageSymbols(index,page);
   if(!Number.isInteger(page)||page<0||page>=pages)return unavailable("Page must be 0 to "+(pages-1)+".",400);
   const {found}=await stored(symbols);
   const pageBars:Record<string,ReturnType<typeof toBars>>={SPY:bars.SPY};
   for(const s of symbols)if(found[s])pageBars[s]=toBars(found[s]);
   const result=runVideoTest(pageBars);
   const keep=(w:typeof result.test)=>({...w,rows:w.rows.filter(r=>symbols.includes(r.symbol))});
   return Response.json({status:"ok",source:storeSource(index),costBps:15,page,pages,total,split:result.split,train:keep(result.train),test:keep(result.test)},{headers});
  }
  if(symbol){
   if(!(symbol in bars)){
    const {found}=await stored([symbol]);
    if(found[symbol])bars[symbol]=toBars(found[symbol]);
   }
   if(!(symbol in bars))return unavailable("No stored history for "+symbol+".",404);
   const report=runAiStrategies(bars[symbol],bars.SPY,symbol);
   // Curves are dropped: the page shows only the numbers.
   return Response.json({status:"ok",source:history.source,report:{...report,results:report.results.map(r=>({...r,equity:[],log:[]}))}},{headers});
  }
  return Response.json({status:"ok",source:history.source,costBps:15,...runVideoTest(bars)},{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("LONG_HISTORY_UNAVAILABLE",error)},{status:500,headers});}
}
