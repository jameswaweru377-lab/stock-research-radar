import {fetchWithoutRedirect} from "../fetch-without-redirect";
import type {SnapshotPage,SnapshotScreen} from "./listing-snapshot";
import type {MarketQuery} from "../studio/market-screener";
const origin="https://radar-market-listings.jameswaweru377.workers.dev";
async function read<T extends SnapshotPage|SnapshotScreen>(params:URLSearchParams,env=process.env,fetcher=fetch):Promise<T|null>{
 const token=env.MARKET_LISTINGS_SNAPSHOT_TOKEN;
 if(!token||! /^[A-Za-z0-9_-]{32,200}$/.test(token))return null;
 try{
  const response=await fetchWithoutRedirect(origin+"/listings?"+params,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(1500)},fetcher);
  if(!response.ok||Number(response.headers.get("content-length"))>256_000){await response.body?.cancel();return null;}
  const result=await response.json() as T;
  if(result.version!==1||!Number.isFinite(Date.parse(result.generatedAt))||!/^\d{4}-\d{2}-\d{2}$/.test(result.session)||!Number.isSafeInteger(result.total)||result.total<1)return null;
  if(params.get("mode")==="history"){if(!("table" in result)||!Array.isArray(result.table?.rows)||result.table.rows.length>50)return null;}
  else if(!("rows" in result)||!Array.isArray(result.rows)||result.rows.length>30)return null;
  return result;
 }catch{return null;}
}
export const readListingPage=(q:string,page:number,env=process.env,fetcher=fetch)=>read<SnapshotPage>(new URLSearchParams({q,page:String(page)}),env,fetcher);
export const readListingScreen=(query:MarketQuery,env=process.env,fetcher=fetch)=>read<SnapshotScreen>(new URLSearchParams({mode:"history",q:query.q,page:String(query.page),list:query.preset,view:query.view,exchange:query.exchange,...(query.sort?{sort:query.sort,dir:query.direction}:{})}),env,fetcher);
