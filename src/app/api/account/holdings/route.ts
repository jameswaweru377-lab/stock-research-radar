import {appJson,appRefuse} from "@/lib/app-request.server";
import {fetchWithoutRedirect} from "@/lib/fetch-without-redirect";
import {readAccountDays,readHoldingsDay} from "@/lib/holdings-account";
import {marketReadOriginAllowed,uniqueRequestCookie} from "@/lib/market/request-guards";
import {accessCookie,authConfig,ownerFor,privateEnabled} from "@/lib/private-session";

export const dynamic="force-dynamic";
const maxBody=200_000,maxDays=365,table="radar_holdings_snapshots",columns="select=day,holdings,removed,updated_at";
class Refused extends Error{constructor(readonly status:number,message:string){super(message);}}
const stale=()=>new Refused(409,"Your account copy changed since this page read it. Nothing was saved. Reload and choose again.");

/** The owner's own token goes to the database, so its row rules apply as well as the checks here. */
async function owner(request:Request){
 const token=uniqueRequestCookie(request,accessCookie),account=token?await ownerFor(token):null,config=authConfig();
 if(!token||!account)throw new Refused(401,"Sign in to continue.");
 if(!config)throw new Refused(503,"Account storage is not configured.");
 const ask=async(query:string,init:RequestInit={})=>{
  const response=await fetchWithoutRedirect(`${config.base}/rest/v1/${table}?${init.method==="POST"?"":`user_id=eq.${encodeURIComponent(account.id)}&`}${query}`,{...init,
   headers:{apikey:config.key,Authorization:"Bearer "+token,Accept:"application/json",...(init.body?{"Content-Type":"application/json"}:{}),...(init.method?{Prefer:"return=representation"}:{Prefer:"count=exact"})},cache:"no-store",signal:AbortSignal.timeout(9000)});
  if(response.status===409)throw stale();
  if(response.status===404)throw new Refused(503,"Holdings storage is not set up yet.");
  if(!response.ok)throw new Refused(503,"Holdings storage is unavailable. Your browser copy is unchanged.");
  const rows:unknown=await response.json();
  if(!Array.isArray(rows))throw new Refused(503,"Holdings storage sent an unexpected reply.");
  // A shortened page must never pass for the whole history.
  if(!init.method&&!query.includes("limit=1")&&Number(response.headers.get("content-range")?.match(/\/(\d+)$/)?.[1])!==rows.length)throw new Refused(503,"The saved history came back incomplete.");
  return rows as Record<string,unknown>[];
 };
 return {id:account.id,ask};
}
const days=(rows:Record<string,unknown>[])=>readAccountDays(rows.map(row=>({day:row.day,rows:row.holdings,removed:row.removed,updatedAt:row.updated_at})));
const failure=(error:unknown)=>error instanceof Refused?appRefuse(error.status,error.message):appRefuse(503,"Holdings storage is unavailable. Your browser copy is unchanged.");

async function readBody(request:Request):Promise<Record<string,unknown>>{
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json"||!request.body)throw new Refused(415,"JSON is required.");
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
 let size=0,text="";
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>maxBody){await reader.cancel();throw new Refused(413,"These holdings are too large to save.");}
   text+=decoder.decode(value,{stream:true});
  }
  const body:unknown=JSON.parse(text+decoder.decode());
  if(!body||typeof body!=="object"||Array.isArray(body))throw new Error();
  return body as Record<string,unknown>;
 }catch(error){throw error instanceof Refused?error:new Refused(400,"The request could not be read.");}
}

/** The saved history, oldest first. ?view=latest gives the phone only the newest day. */
export async function GET(request:Request){
 if(!privateEnabled()||!marketReadOriginAllowed(request))return appRefuse(403,"Not available.");
 const search=new URL(request.url).search;
 if(search&&search!=="?view=latest")return appRefuse(400,"Unknown view.");
 try{
  const {id,ask}=await owner(request);
  return appJson({accountId:id,days:days(await ask(columns+(search?"&order=day.desc&limit=1":"&order=day.asc")))});
 }catch(error){return failure(error);}
}

/** Saves one day, removes one day, or removes the whole account copy. A save or removal names the version it replaces. */
export async function POST(request:Request){
 const site=request.headers.get("sec-fetch-site");
 if(!privateEnabled()||request.headers.get("origin")!==new URL(request.url).origin||(site&&site!=="same-origin"))return appRefuse(403,"Not available.");
 try{
  const {id,ask}=await owner(request),body=await readBody(request);
  if(body.accountId!==id)throw new Refused(409,"Account changed. Reload the page.");
  if(body.action==="delete-all"){
   if(body.confirmation!=="delete-account-holdings")throw new Refused(400,"Confirm the deletion first.");
   await ask("select=day",{method:"DELETE"});
   return appJson({accountId:id,days:[]});
  }
  const {expected}=body,version=typeof expected==="string"&&Number.isFinite(Date.parse(expected))?"&updated_at=eq."+encodeURIComponent(expected):null;
  if(body.action==="delete-day"){
   if(!version||typeof body.day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(body.day))throw new Refused(400,"The request could not be read.");
   if(!(await ask(`select=day&day=eq.${body.day}${version}`,{method:"DELETE"})).length)throw stale();
   return appJson({accountId:id,days:[]});
  }
  if(body.action!=="save"||(expected!==null&&!version))throw new Refused(400,"The request could not be read.");
  let next:ReturnType<typeof readHoldingsDay>;
  try{next=readHoldingsDay(body);}catch{throw new Refused(400,"These holdings are not valid. Nothing was saved.");}
  const values={holdings:next.rows,removed:next.removed,updated_at:new Date().toISOString()};
  if(!version&&(await ask("select=day&order=day.asc")).length>=maxDays)throw new Refused(409,"Your account has reached the limit of 365 saved days.");
  const saved=version
   ?await ask(`${columns}&day=eq.${next.day}${version}`,{method:"PATCH",body:JSON.stringify(values)})
   :await ask(columns,{method:"POST",body:JSON.stringify({user_id:id,day:next.day,...values})});
  if(!saved.length)throw stale();
  return appJson({accountId:id,days:days(saved)});
 }catch(error){return failure(error);}
}
