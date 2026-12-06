import {beforeEach,describe,expect,it,vi} from "vitest";
vi.mock("@/lib/private-session",()=>({accessCookie:"radar-access",authConfig:()=>({base:"https://example.test",key:"test"}),validAccess:(v:unknown)=>v==="a.b.c",ownerFor:vi.fn()}));
vi.mock("@/lib/fetch-without-redirect",()=>({fetchWithoutRedirect:vi.fn()}));
import {ownerFor} from "@/lib/private-session";
import {fetchWithoutRedirect} from "@/lib/fetch-without-redirect";
import {GET,POST} from "./route";
const url="https://radar.test/api/account/notifications";
const cookie={cookie:"radar-access=a.b.c"};
beforeEach(()=>vi.resetAllMocks());
describe("owner inbox",()=>{
 it("rejects anonymous and non-owner requests",async()=>{
  expect((await GET(new Request(url))).status).toBe(401);
  vi.mocked(ownerFor).mockResolvedValue(null);
  expect((await GET(new Request(url,{headers:cookie}))).status).toBe(403);
  expect(fetchWithoutRedirect).not.toHaveBeenCalled();
 });
 it("returns exact count separately from the page",async()=>{
  vi.mocked(ownerFor).mockResolvedValue({id:"owner",email:"owner@example.test",name:null});
  vi.mocked(fetchWithoutRedirect).mockImplementation(async(_,init)=>init?.method==="HEAD"?new Response(null,{headers:{"content-range":"0-0/31"}}):Response.json([]));
  const response=await GET(new Request(url+"?page=1",{headers:cookie}));
  expect(await response.json()).toEqual({rows:[],unread:31});
  expect(vi.mocked(fetchWithoutRedirect).mock.calls[0][0]).toContain("offset=25");
 });
 it("rejects cross-origin mutation",async()=>{
  expect((await POST(new Request(url,{method:"POST",headers:{...cookie,origin:"https://foreign.test"}}))).status).toBe(403);
 });
});
