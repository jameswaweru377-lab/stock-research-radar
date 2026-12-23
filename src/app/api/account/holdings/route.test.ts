import {beforeEach,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor,authConfig,fetchWithoutRedirect}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn(),authConfig:vi.fn(),fetchWithoutRedirect:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled,ownerFor,authConfig,accessCookie:"radar-access"}));
vi.mock("@/lib/fetch-without-redirect",()=>({fetchWithoutRedirect}));
import {GET,POST} from "./route";

const rows=[{account:"Demo",label:"AAA",shares:"1.5",valueCents:100}],stamp="2026-12-20T10:00:00.123+00:00";
const row=(day="2026-12-20")=>({day,holdings:rows,removed:[],updated_at:stamp}),out=(day="2026-12-20")=>({day,rows,removed:[],updatedAt:stamp});
const headers={cookie:"radar-access=a.b.c",origin:"https://example.test"};
const get=(search="",over={})=>GET(new Request("https://example.test/api/account/holdings"+search,{headers:{...headers,...over}}));
const post=(body:object,over={})=>POST(new Request("https://example.test/api/account/holdings",{method:"POST",headers:{...headers,"content-type":"application/json",...over},body:JSON.stringify({accountId:"owner",...body})}));
const reply=(list:unknown[],status=200,total=list.length)=>Response.json(list,{status,headers:{"content-range":"0-0/"+total}});
const calls=()=>fetchWithoutRedirect.mock.calls.map(([url,init])=>[init.method??"GET",new URL(url).search] as const);
const save={action:"save",day:"2026-12-20",rows,removed:[],expected:null};
beforeEach(()=>{
 vi.resetAllMocks();
 privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"owner"});authConfig.mockReturnValue({base:"https://db.test",key:"public"});
 fetchWithoutRedirect.mockImplementation(async()=>reply([]));
});

it("reads the whole history, or only the latest day for the phone",async()=>{
 fetchWithoutRedirect.mockImplementation(async()=>reply([row()]));
 const response=await get();
 expect(await response.json()).toEqual({accountId:"owner",days:[out()]});
 expect(response.headers.get("cache-control")).toBe("private, no-store");
 fetchWithoutRedirect.mockImplementation(async()=>reply([row()],200,9));
 expect((await (await get("?view=latest")).json()).days).toHaveLength(1);
 expect(calls()[1][1]).toContain("order=day.desc&limit=1");
 expect(fetchWithoutRedirect.mock.calls[0][1].headers).toMatchObject({Authorization:"Bearer a.b.c",apikey:"public"});
});
it("never passes a shortened or unreadable history off as complete",async()=>{
 fetchWithoutRedirect.mockImplementation(async()=>reply([row()],200,2));
 expect((await get()).status).toBe(503);
 fetchWithoutRedirect.mockImplementation(async()=>reply([{...row(),holdings:[{}]}]));
 expect((await get()).status).toBe(503);
});
it("adds a new day and replaces only the version it was shown",async()=>{
 fetchWithoutRedirect.mockImplementation(async(_,init)=>reply(init.method?[row()]:[]));
 expect(await (await post(save)).json()).toEqual({accountId:"owner",days:[out()]});
 expect(JSON.parse(fetchWithoutRedirect.mock.calls[1][1].body)).toMatchObject({user_id:"owner",day:"2026-12-20",holdings:rows});
 fetchWithoutRedirect.mockClear();
 expect((await post({...save,expected:stamp})).status).toBe(200);
 expect(calls()).toEqual([["PATCH",expect.stringContaining("user_id=eq.owner")]]);
 expect(new URLSearchParams(calls()[0][1]).get("updated_at")).toBe("eq."+stamp);
});
it("refuses an outdated save, removal or a day someone else added",async()=>{
 expect((await post({...save,expected:stamp})).status).toBe(409);
 expect((await post({action:"delete-day",day:"2026-12-20",expected:stamp})).status).toBe(409);
 fetchWithoutRedirect.mockImplementation(async(_,init)=>init.method?reply([],409):reply([]));
 expect((await post(save)).status).toBe(409);
 expect((await post({...save,accountId:"other"})).status).toBe(409);
});
it("stops at 365 days",async()=>{
 fetchWithoutRedirect.mockImplementation(async()=>reply(Array.from({length:365},()=>({day:"x"}))));
 expect((await post(save)).status).toBe(409);
 expect(calls().map(([method])=>method)).toEqual(["GET"]);
});
it.each([{rows:[]},{day:"2026-02-31"},{removed:["other"]},{expected:"x"},{expected:undefined},{rows:[{...rows[0],shares:"-1"}]},{action:"other"},{action:"delete-all"},{action:"delete-day",day:"2026-12-20&x=1",expected:stamp}])("sends nothing to storage for %j",async bad=>{
 expect((await post({...save,...bad})).status).toBe(400);
 expect(fetchWithoutRedirect).not.toHaveBeenCalled();
});
it("removes the account copy only when confirmed",async()=>{
 expect((await post({action:"delete-all",confirmation:"delete-account-holdings"})).status).toBe(200);
 expect(calls()).toEqual([["DELETE","?user_id=eq.owner&select=day"]]);
});
it("refuses strangers, other sites and oversized requests before touching storage",async()=>{
 expect((await get("",{"sec-fetch-site":"cross-site"})).status).toBe(403);
 expect((await get("?x=1")).status).toBe(400);
 expect((await post(save,{origin:"https://evil.test"})).status).toBe(403);
 expect((await post(save,{"content-type":"text/plain"})).status).toBe(415);
 expect((await post({...save,pad:"x".repeat(200_001)})).status).toBe(413);
 expect((await get("",{cookie:"radar-access=a.b.c; radar-access=d.e.f"})).status).toBe(401);
 ownerFor.mockResolvedValue(null);
 expect((await get()).status).toBe(401);expect((await post(save)).status).toBe(401);
 privateEnabled.mockReturnValue(false);
 expect((await get()).status).toBe(403);expect((await post(save)).status).toBe(403);
 expect(fetchWithoutRedirect).not.toHaveBeenCalled();
});
it("says so when storage is missing or down",async()=>{
 fetchWithoutRedirect.mockImplementation(async()=>reply([],404));
 expect(await (await get()).json()).toEqual({error:"Holdings storage is not set up yet."});
 fetchWithoutRedirect.mockRejectedValue(new Error("down"));
 expect((await get()).status).toBe(503);
});
