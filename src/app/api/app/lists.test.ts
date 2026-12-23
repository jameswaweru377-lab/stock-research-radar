import {beforeEach,describe,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor,readStrongSnapshot,readStrongRising}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn(),readStrongSnapshot:vi.fn(),readStrongRising:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
vi.mock("@/lib/market/listing-snapshot.server",()=>({readStrongSnapshot,readStrongRising}));
import {GET as today} from "./today/route";
import {GET as ranked} from "./ranked/route";
const ask=(get:typeof today,headers:Record<string,string>={})=>get(new Request("https://example.test/api/app",{headers:{cookie:"radar-access=a.b.c",origin:"https://example.test",...headers}}));
const up=[{symbol:"LLY",name:"Eli Lilly",price:1041.3,percentChange:3.2}],down=[{symbol:"V",name:"Visa",price:351.2,percentChange:-0.3}];
const row={symbol:"NVDA",name:"NVIDIA Corporation",sector:"Technology",price:184.2,change1d:null,r6:0.41};
beforeEach(()=>{
 vi.resetAllMocks();
 privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"owner"});
 readStrongSnapshot.mockResolvedValue({session:"2026-12-22",windows:[{symbol:"X"}],day:{up,down}});
 readStrongRising.mockResolvedValue({session:"2026-12-22",rows:[{...row,score:99,sparkline:[1,2]}],tiny:[row]});
});
it("passes on the saved strong companies",async()=>{
 expect(await (await ask(today)).json()).toEqual({session:"2026-12-22",up,down});
});
it("passes on the ranked list in its order, with missing changes left empty",async()=>{
 readStrongRising.mockResolvedValue({session:"2026-12-22",rows:[row,...Array.from({length:120},()=>({...row,symbol:"AMD"}))],tiny:[]});
 const data=await (await ask(ranked)).json();
 expect(data.rows).toHaveLength(100);
 expect(data.rows[0]).toEqual(row);
});
describe.each([["today",today,readStrongSnapshot],["ranked",ranked,readStrongRising]] as const)("%s",(_,get,read)=>{
 it("serves only the owner on this site",async()=>{
  const refused=async(status:number,headers?:Record<string,string>)=>{
   const response=await ask(get,headers);
   expect(response.status).toBe(status);
   expect(response.headers.get("cache-control")).toBe("private, no-store");
   expect(await response.json()).toEqual({error:expect.any(String)});
  };
  await refused(403,{origin:"https://evil.test"});
  await refused(403,{"sec-fetch-site":"cross-site"});
  await refused(401,{cookie:"radar-access=a.b.c; radar-access=x.y.z"});
  ownerFor.mockResolvedValue(null);await refused(401);
  ownerFor.mockRejectedValue(new Error("down"));await refused(503);
  privateEnabled.mockReturnValue(false);await refused(403);
  expect(read).not.toHaveBeenCalled();
 });
 it("says when the saved list is missing",async()=>{
  readStrongSnapshot.mockResolvedValue({session:null,windows:[],day:{up:[],down:[]}});
  readStrongRising.mockResolvedValue(null);
  expect((await ask(get)).status).toBe(503);
 });
});
