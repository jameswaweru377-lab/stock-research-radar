import {describe,it,expect,vi} from "vitest";
import {insertAndDeliver,sendTelegram,type AlertRow} from "./delivery";
const id="00000000-0000-4000-8000-000000000001";
const env={SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_"+"x".repeat(25),RADAR_RESEARCH_OWNER_ID:id,RADAR_NOTIFICATION_TOKEN:"a".repeat(64),TELEGRAM_BOT_TOKEN:"123:synthetic",TELEGRAM_CHAT_ID:"123"};
const row:AlertRow={kind:"test",title:"Test",body:"Synthetic",url:"/notifications",dedupe_key:"test",data:{source:"fixture",asOf:"2026-12-06T12:00:00Z"}};
describe("server delivery",()=>{
 it("stores before Telegram and records receipt",async()=>{
  const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({id})).mockResolvedValueOnce(Response.json({ok:true})).mockResolvedValueOnce(Response.json({recorded:true}));
  expect(await insertAndDeliver(row,env,fetcher)).toMatchObject({inApp:"Sent",telegram:"Sent"});
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({p_action:"insert",p_owner:id,p_row:row});
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toMatchObject({text:"Test\nSynthetic\nhttps://stock-research-radar.jameswaweru377.workers.dev/notifications"});
  expect(JSON.parse(String(fetcher.mock.calls[2][1]?.body))).toMatchObject({p_action:"telegram-delivered",p_id:id});
 });
 it("never sends on duplicate or failed storage",async()=>{
  const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({id:null})).mockResolvedValueOnce(new Response(null,{status:403}));
  expect(await insertAndDeliver(row,env,fetcher)).toMatchObject({telegram:"Skipped"});
  await expect(insertAndDeliver(row,env,fetcher)).rejects.toThrow("Notification storage unavailable");
  expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it("keeps inbox when Telegram fails or is absent",async()=>{
  const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({id})).mockResolvedValueOnce(new Response(null,{status:429})).mockResolvedValueOnce(Response.json({id}));
  expect(await insertAndDeliver(row,env,fetcher)).toMatchObject({inApp:"Sent",telegram:"Failed"});
  expect(await insertAndDeliver(row,{...env,TELEGRAM_BOT_TOKEN:undefined},fetcher)).toMatchObject({inApp:"Sent",telegram:"Not set up"});
  expect(fetcher).toHaveBeenCalledTimes(3);
 });
 it("refuses arbitrary links and redirects",async()=>{
  const fetcher=vi.fn<typeof fetch>().mockResolvedValue(new Response(null,{status:302,headers:{location:"https://elsewhere.test"}}));
  expect(await sendTelegram({...row,url:"//elsewhere.test"},env,fetcher)).toBe("Failed");
  expect(fetcher).not.toHaveBeenCalled();
  expect(await sendTelegram(row,env,fetcher)).toBe("Failed");
 });
});
