import {accessCookie,ownerFor,validAccess} from "@/lib/private-session";
import {insertAndDeliver,notificationRpc,telegramConfigured} from "@/lib/alerts/delivery";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
async function handle(request:Request,write:boolean){
 const origin=request.headers.get("origin"),site=request.headers.get("sec-fetch-site");
 if(((write||origin!==null)&&origin!==new URL(request.url).origin)||(site!==null&&site!=="same-origin"))return json({error:"Same origin required"},403);
 const token=(request.headers.get("cookie")??"").split(";").map(s=>s.trim()).find(s=>s.startsWith(accessCookie+"="))?.slice(accessCookie.length+1);
 if(!validAccess(token))return json({error:"Sign in required"},401);
 try{
  const user=await ownerFor(token);
  if(!user||user.id!==process.env.RADAR_RESEARCH_OWNER_ID)return json({error:"Owner required"},403);
  const env=process.env;
  if(!write){
   let inApp="Unavailable";try{if((await notificationRpc(env,"status"))?.ready===true)inApp="Ready"}catch{}
   return json({inApp,telegram:telegramConfigured(env)?"Configured":"Not set up",webPush:"Daily report only"});
  }
  const now=new Date();
  const result=await insertAndDeliver({kind:"test",title:"Radar test notification",body:"Your notification inbox is connected. This is a test, not a market alert.",url:"/notifications",dedupe_key:"test:"+user.id+":"+Math.floor(now.valueOf()/60000),data:{source:"Owner test",asOf:now.toISOString()}},env);
  return json({...result,webPush:"Not used"});
 }catch{return json({inApp:"Failed",telegram:"Not attempted",reason:"Notification storage unavailable",webPush:"Not used"},503)}
}
export const GET=(request:Request)=>handle(request,false);
export const POST=(request:Request)=>handle(request,true);
