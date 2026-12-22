import { accessCookie,authConfig,ownerFor,validAccess } from "@/lib/private-session";
import { fetchWithoutRedirect } from "@/lib/fetch-without-redirect";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
async function handle(request:Request,write:boolean){
 const origin=request.headers.get("origin"),site=request.headers.get("sec-fetch-site");
 if((write||origin!==null)&&origin!==new URL(request.url).origin||site!==null&&site!=="same-origin")return json({error:"Same origin required"},403);
 const token=(request.headers.get("cookie")??"").split(";").map(s=>s.trim()).find(s=>s.startsWith(accessCookie+"="))?.slice(accessCookie.length+1);
 if(!validAccess(token))return json({error:"Sign in required"},401);
 try{
  const user=await ownerFor(token),cfg=authConfig();
  if(!user)return json({error:"Owner required"},403);
  if(!cfg)return json({error:"Unavailable"},503);
  const query=new URLSearchParams({owner:"eq."+user.id});
  const call=(q:URLSearchParams,init:RequestInit={})=>fetchWithoutRedirect(cfg.base+"/rest/v1/radar_notifications?"+q,{...init,headers:{apikey:cfg.key,Authorization:"Bearer "+token,...init.headers},cache:"no-store",signal:AbortSignal.timeout(8000)});
  if(write){
   if(!request.headers.get("content-type")?.startsWith("application/json"))return json({error:"JSON required"},415);
   const reader=request.body?.getReader();if(!reader)return json({error:"Body required"},400);
   let size=0,raw="";const decoder=new TextDecoder();
   try{while(true){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>512){await reader.cancel();return json({error:"Request too large"},413)}raw+=decoder.decode(next.value,{stream:true})}raw+=decoder.decode()}finally{reader.releaseLock()}
   let body;try{body=JSON.parse(raw)}catch{return json({error:"Invalid request"},400)}
   if(body?.action==="prune"){
    const result=await fetchWithoutRedirect(cfg.base+"/rest/v1/rpc/radar_notifications_prune",{method:"POST",headers:{apikey:cfg.key,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:"{}",cache:"no-store",signal:AbortSignal.timeout(8000)});
    return result.ok?json({ok:true}):json({error:"Unavailable"},503);
   }
   if(body?.action==="read"&&typeof body.id==="string"&&uuid.test(body.id))query.set("id","eq."+body.id);
   else if(body?.action!=="read-all")return json({error:"Invalid action"},400);
   query.set("read_at","is.null");
   const result=await call(query,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({read_at:new Date().toISOString()})});
   return result.ok?json({ok:true}):json({error:"Unavailable"},503);
  }
  const params=new URL(request.url).searchParams;
  const raw=params.get("page")??"0",view=params.get("view")??"unread";
  if(view!=="unread"&&view!=="older")return json({error:"Invalid inbox view"},400);
  if(!/^\d{1,4}$/.test(raw))return json({error:"Invalid page"},400);
  const countQuery=new URLSearchParams(query);countQuery.set("read_at","is.null");countQuery.set("select","id");
  query.set("select","id,kind,symbol,title,body,url,created_at,read_at,delivered_push_at,delivered_telegram_at,telegram_status,push_status,data");
  // Filter before paging: old read messages must never displace unread alerts.
  query.set("read_at",view==="older"?"gt."+new Date(Date.now()-86_400_000).toISOString():"is.null");
  query.set("order",view==="older"?"read_at.desc,id.desc":"created_at.desc,id.desc");query.set("limit","25");query.set("offset",String(Number(raw)*25));
  const [rows,count]=await Promise.all([call(query),call(countQuery,{method:"HEAD",headers:{Prefer:"count=exact",Range:"0-0"}})]);
  const unread=count.headers.get("content-range")?.split("/").at(-1);
  if(!rows.ok||!count.ok||!unread||!/^\d+$/.test(unread))return json({error:"Unavailable"},503);
  return json({rows:await rows.json(),unread:Number(unread)});
 }catch{return json({error:"Unavailable"},503)}
}
export const GET=(request:Request)=>handle(request,false);
export const POST=(request:Request)=>handle(request,true);
