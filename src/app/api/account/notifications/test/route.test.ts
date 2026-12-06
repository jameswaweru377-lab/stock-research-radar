import {beforeEach,describe,it,expect,vi} from "vitest";
vi.mock("@/lib/private-session",()=>({accessCookie:"radar-access",validAccess:(v:unknown)=>v==="a.b.c",ownerFor:vi.fn()}));
vi.mock("@/lib/alerts/delivery",()=>({insertAndDeliver:vi.fn(),notificationRpc:vi.fn(),telegramConfigured:vi.fn()}));
vi.mock("@/lib/alerts/cron",()=>({engineRpc:vi.fn(async()=>null)}));
vi.mock("@/lib/studio/web-push-server",()=>({sendAlertPush:vi.fn(async()=>"Sent"),pushConfiguration:vi.fn()}));
import {ownerFor} from "@/lib/private-session";
import {insertAndDeliver} from "@/lib/alerts/delivery";
import {POST} from "./route";
const id="00000000-0000-4000-8000-000000000001";
const url="https://radar.test/api/account/notifications/test";
const headers={cookie:"radar-access=a.b.c",origin:"https://radar.test"};
beforeEach(()=>{vi.clearAllMocks();vi.stubEnv("RADAR_RESEARCH_OWNER_ID",id)});
describe("owner test",()=>{
 it("rejects unauthorized requests without delivery",async()=>{
  expect((await POST(new Request(url,{method:"POST",headers:{origin:"https://radar.test"}}))).status).toBe(401);
  expect((await POST(new Request(url,{method:"POST",headers:{...headers,origin:"https://other.test"}}))).status).toBe(403);
  vi.mocked(ownerFor).mockResolvedValue({id:"other",email:"x@example.test",name:null});
  expect((await POST(new Request(url,{method:"POST",headers}))).status).toBe(403);
  expect(insertAndDeliver).not.toHaveBeenCalled();
 });
 it("inserts only fixed server-generated test content",async()=>{
  vi.mocked(ownerFor).mockResolvedValue({id,email:"x@example.test",name:null});
  vi.mocked(insertAndDeliver).mockResolvedValue({inApp:"Sent",telegram:"Sent",reason:undefined,id:"00000000-0000-4000-8000-000000000002"});
  const result=await POST(new Request(url,{method:"POST",headers,body:'{"title":"untrusted"}'}));
  expect(await result.json()).toMatchObject({inApp:"Sent",telegram:"Sent",webPush:"Sent"});
  expect(vi.mocked(insertAndDeliver).mock.calls[0][0]).toMatchObject({kind:"test",title:"Radar test notification",url:"/notifications"});
 });
});
