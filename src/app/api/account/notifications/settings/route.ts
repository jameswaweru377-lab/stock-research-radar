import {accessCookie,validAccess,ownerFor} from "@/lib/private-session";
import {engineRpc} from "@/lib/alerts/cron";
import {defaults,parseSettings} from "@/lib/alerts/engine";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function handle(req:Request,write:boolean){
 const origin=req.headers.get("origin"),site=req.headers.get("sec-fetch-site");
 if(((write||origin!==null)&&origin!==new URL(req.url).origin)||(site!==null&&site!=="same-origin"))return json({error:"Same origin required"},403);
 const token=(req.headers.get("cookie")??"").split(";").map(s=>s.trim()).find(s=>s.startsWith(accessCookie+"="))?.slice(accessCookie.length+1);
 if(!validAccess(token))return json({error:"Sign in required"},401);
 try{
  const user=await ownerFor(token);if(!user||user.id!==process.env.RADAR_RESEARCH_OWNER_ID)return json({error:"Owner required"},403);
  if(!write){const s=await engineRpc(process.env,"settings");return json(s===null?defaults:parseSettings(s))}
  if(!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"JSON required"},415);
  const reader=req.body?.getReader();if(!reader)return json({error:"Invalid settings"},400);
  let raw="",size=0;const decoder=new TextDecoder();try{while(true){const n=await reader.read();if(n.done)break;size+=n.value.byteLength;if(size>4096){await reader.cancel();return json({error:"Too large"},413)}raw+=decoder.decode(n.value,{stream:true})}raw+=decoder.decode()}finally{reader.releaseLock()}
  const s=parseSettings(JSON.parse(raw));if(!s)return json({error:"Invalid settings"},400);
  await engineRpc(process.env,"save-settings",s);return json(s);
 }catch{return json({error:"Settings unavailable"},503)}
}
export const GET=(req:Request)=>handle(req,false);
export const POST=(req:Request)=>handle(req,true);
