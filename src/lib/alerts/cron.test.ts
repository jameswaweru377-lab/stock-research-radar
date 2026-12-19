import {expect,it,vi} from "vitest";
import {runAlerts} from "./cron";
const env={SUPABASE_URL:"https://"+"a".repeat(20)+".supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_"+"b".repeat(24),RADAR_RESEARCH_OWNER_ID:"11111111-1111-4111-8111-111111111111",RADAR_NOTIFICATION_TOKEN:"c".repeat(64)};
it("claims alerts with the daily limit the owner saved, not a lower hidden one",async()=>{
 const limits:number[]=[];
 const fetcher=vi.fn(async(_url:unknown,init?:RequestInit)=>{
  const body=JSON.parse(String(init?.body));
  if(body.p_action==="state")return Response.json({settings:{watchlist:true,runners:true,momentum:false,events:true,digests:false,watchlistPct:3,runnerPct:10,minDollarVolume:1000000,quietStart:"00:30",quietEnd:"06:30",dailyLimit:15,telegram:true,phonePush:true},watchlist:[],history:[]});
  if(body.p_action==="claim")limits.push(body.p_data.limit);
  return Response.json(null);
 });
 await runAlerts(new Date("2026-12-19T12:00:00Z"),env,undefined,fetcher as unknown as typeof fetch,()=>{});
 expect(limits).toEqual([15]);
});
