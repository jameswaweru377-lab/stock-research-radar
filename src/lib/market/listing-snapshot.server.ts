import {getCloudflareContext} from "@opennextjs/cloudflare";
import type {SnapshotPage,SnapshotScreen} from "./listing-snapshot";
import type {MarketQuery} from "../studio/market-screener";
type ListingsService={fetch(request:Request):Promise<Response>};
function serviceBinding():ListingsService|undefined{
 try{return (getCloudflareContext().env as unknown as {MARKET_LISTINGS?:ListingsService}).MARKET_LISTINGS;}catch{return undefined;}
}
async function read<T extends SnapshotPage|SnapshotScreen>(params:URLSearchParams,binding=serviceBinding()):Promise<T|null>{
 if(!binding)return null;
 try{
  const response=await binding.fetch(new Request("https://market-listings.internal/listings?"+params,{signal:AbortSignal.timeout(1500)}));
  if(!response.ok||Number(response.headers.get("content-length"))>256_000){await response.body?.cancel();return null;}
  const result=await response.json() as T;
  if(result.version!==1||!Number.isFinite(Date.parse(result.generatedAt))||!/^\d{4}-\d{2}-\d{2}$/.test(result.session)||!Number.isSafeInteger(result.total)||result.total<1)return null;
  if(params.get("mode")==="history"){if(!("table" in result)||!Array.isArray(result.table?.rows)||result.table.rows.length>50)return null;}
  else if(!("rows" in result)||!Array.isArray(result.rows)||result.rows.length>30)return null;
  return result;
 }catch{return null;}
}
export const readListingPage=(q:string,page:number,binding=serviceBinding())=>read<SnapshotPage>(new URLSearchParams({q,page:String(page)}),binding);
export const readListingScreen=(query:MarketQuery,binding=serviceBinding())=>read<SnapshotScreen>(new URLSearchParams({mode:"history",q:query.q,page:String(query.page),list:query.preset,view:query.view,exchange:query.exchange,...(query.sort?{sort:query.sort,dir:query.direction}:{})}),binding);
