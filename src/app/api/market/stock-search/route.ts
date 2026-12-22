import {privateEnabled} from "@/lib/private-session";
import {readListingPage} from "@/lib/market/listing-snapshot.server";
import {parseStockSearch,resolveStockSearch} from "@/lib/market/stock-search";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
/** Existing saved listings only; no price, news, SEC or AI fetch. */
export async function GET(request:Request){
 if(!privateEnabled())return json({status:"unavailable",reason:"Sign in to search stocks."},403);
 const params=new URL(request.url).searchParams,query=parseStockSearch(params.get("q"));
 if(!query||params.getAll("q").length!==1||[...params.keys()].some(key=>key!=="q"))return json({status:"error",reason:"Enter a company name or ticker (1–80 characters)."},400);
 try{
  let snapshot=await readListingPage(query,1,undefined,{by:"marketCap",dir:"desc"});
  if(!snapshot)return json({status:"unavailable",reason:"The saved listings are temporarily unavailable. Try again shortly."},503);
  let result=resolveStockSearch(query,snapshot.rows,snapshot.matches);
  // Share-class tickers sometimes use a dash instead of a dot.
  if(!result.results.length&&/^[A-Z]+-[A-Z]$/i.test(query)){
   const alternate=query.replace("-",".");
   snapshot=await readListingPage(alternate,1,undefined,{by:"marketCap",dir:"desc"});
   if(!snapshot)return json({status:"unavailable",reason:"The saved listings are temporarily unavailable. Try again shortly."},503);
   result=resolveStockSearch(alternate,snapshot.rows,snapshot.matches);
  }
  return json({status:"ok",session:snapshot.session,...result});
 }catch{return json({status:"unavailable",reason:"Stock search is temporarily unavailable. Try again shortly."},503);}
}
