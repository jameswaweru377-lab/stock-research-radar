import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
vi.mock("../../../lib/private-session",()=>({accessCookie:"radar-access",privateEnabled:()=>true,isOwner:()=>true,validSession:()=>true,setSession:vi.fn(),clearSessionCookies:(r:Response)=>r}));
vi.mock("../../../lib/fetch-without-redirect",()=>({fetchWithoutRedirect:vi.fn()}));
import {fetchWithoutRedirect} from "../../../lib/fetch-without-redirect";
import {GET,POST} from "./route";
const owner="00000000-0000-4000-8000-000000000001";
const other="00000000-0000-4000-8000-000000000002";
const url="https://radar.test/api/account";
type Row={user_id:string;symbol:string;category:string};
let rows:Row[];
const get=()=>GET(new Request(url+"?view=watchlist",{headers:{cookie:"radar-access=a.b.c"}}));
const post=(body:Record<string,unknown>,origin="https://radar.test")=>POST(new Request(url,{method:"POST",headers:{cookie:"radar-access=a.b.c","content-type":"application/json",origin},body:JSON.stringify({accountId:owner,...body})}));
beforeEach(()=>{
 vi.stubEnv("RADAR_CLOUD_SYNC_ENABLED","true");vi.stubEnv("SUPABASE_URL","https://abcdefghijklmnopqrst.supabase.co");vi.stubEnv("SUPABASE_PUBLISHABLE_KEY","sb_publishable_abcdefghijklmnopqrstuvwxyz");
 rows=[{user_id:owner,symbol:"AAPL",category:"normal"},{user_id:owner,symbol:"NVDA",category:"volatile"}];
 vi.mocked(fetchWithoutRedirect).mockReset();
 vi.mocked(fetchWithoutRedirect).mockImplementation(async(input,init)=>{
  const u=new URL(String(input));
  if(u.pathname==="/auth/v1/user")return Response.json({id:owner,is_anonymous:false,role:"authenticated",email:"test@example.test",email_confirmed_at:"2026-12-01T00:00:00Z"});
  if(u.pathname!=="/rest/v1/radar_watchlist_items")throw Error("unexpected endpoint");
  if(init?.method==="POST"){for(const row of JSON.parse(String(init.body)) as Row[])if(!rows.some(r=>r.symbol===row.symbol))rows.push({...row,category:row.category??"normal"});return new Response(null,{status:201});}
  if(init?.method==="PATCH"){
   if(u.searchParams.get("user_id")!=="eq."+owner)throw Error("unscoped patch");
   const {category}=JSON.parse(String(init.body));rows=rows.map(row=>u.searchParams.get("symbol")==="eq."+row.symbol?{...row,category}:row);return new Response(null,{status:204});
  }
  if(init?.method==="DELETE"){rows=rows.filter(row=>u.searchParams.get("symbol")!=="eq."+row.symbol);return new Response(null,{status:204});}
  return Response.json(rows,{headers:{"content-range":"0-"+Math.max(0,rows.length-1)+"/"+rows.length}});
 });
});
afterEach(()=>vi.unstubAllEnvs());
describe("account watchlist categories",()=>{
 it("returns the union and the volatile subset, without losing normal stocks",async()=>{
  expect(await (await get()).json()).toEqual({accountId:owner,symbols:["AAPL","NVDA"],volatileSymbols:["NVDA"]});
 });
 it("adds, reclassifies and removes a symbol without duplicating it",async()=>{
  expect(await (await post({action:"watchlist-set-category",symbol:"AMD",category:"volatile"})).json()).toMatchObject({symbols:["AAPL","NVDA","AMD"],volatileSymbols:["NVDA","AMD"]});
  expect(await (await post({action:"watchlist-set-category",symbol:"NVDA",category:"normal"})).json()).toMatchObject({volatileSymbols:["AMD"]});
  expect(rows.filter(r=>r.symbol==="NVDA")).toHaveLength(1);
  expect(await (await post({action:"watchlist-remove",symbol:"AMD"})).json()).toMatchObject({symbols:["AAPL","NVDA"],volatileSymbols:[]});
 });
 it("keeps legacy adds and imports normal without overwriting existing categories",async()=>{
  expect(await (await post({action:"watchlist-add",symbol:"NVDA"})).json()).toMatchObject({volatileSymbols:["NVDA"]});
  expect(await (await post({action:"watchlist-import",symbols:["MSFT","NVDA"],confirmation:"import-browser-watchlist"})).json()).toMatchObject({symbols:["AAPL","NVDA","MSFT"],volatileSymbols:["NVDA"]});
  expect(rows.find(r=>r.symbol==="MSFT")?.category).toBe("normal");
 });
 it("rejects invalid categories, wrong account, cross-origin and bad provider ownership",async()=>{
  expect((await post({action:"watchlist-set-category",symbol:"AAPL",category:"unknown"})).status).toBe(400);
  expect((await post({action:"watchlist-set-category",symbol:"AAPL",category:"volatile",accountId:other})).status).toBe(409);
  expect((await post({action:"watchlist-set-category",symbol:"AAPL",category:"volatile"},"https://other.test")).status).toBe(403);
  expect(rows[0].category).toBe("normal");
  rows[0].user_id=other;expect((await get()).status).toBe(503);
 });
 it("fails safely when the stored category is invalid",async()=>{rows[0].category="bad";expect((await get()).status).toBe(503);});
});
