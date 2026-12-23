import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {NextRequest} from "next/server";
import {proxy,bearerJob} from "./proxy";
import {healthShellAuthorized} from "./lib/health-auth";
import {accessCookie} from "./lib/private-session";
import {GET} from "./app/api/studio/issuer-screen-cron/route";
describe("private-site market-wide issuer cron",()=>{
 afterEach(()=>vi.unstubAllEnvs());
 it("passes the exact cron route through owner login middleware but not lookalikes",async()=>{
  vi.stubEnv("RADAR_PRIVATE_SITE_ENABLED","true");
  const base="https://stock-research-radar.vercel.app";
  expect((await proxy(new NextRequest(base+"/api/studio/issuer-screen-cron"))).headers.get("x-middleware-next")).toBe("1");
  expect((await proxy(new NextRequest(base+"/api/studio/momentum-cron"))).headers.get("x-middleware-next")).toBe("1");
  expect((await proxy(new NextRequest(base+"/api/studio/issuer-screen-cron-extra"))).status).toBe(401);
  expect((await proxy(new NextRequest(base+"/api/studio/momentum-cron-extra"))).status).toBe(401);
 });
 it("still requires the cron bearer credential at the route itself",async()=>{
  vi.stubEnv("CRON_SECRET","abcdefghijklmnopqrstuvwxyz123456");
  const response=await GET(new Request("https://stock-research-radar.vercel.app/api/studio/issuer-screen-cron"));
  expect(response.status).toBe(401);
 });
});

it("allows a synthetic HTML health check only for fixed page shells, never owner APIs or non-GET requests",async()=>{
 const secret="health-only-token-abcdefghijklmnopqrstuvwxyz";vi.stubEnv("RADAR_PRIVATE_SITE_ENABLED","true");vi.stubEnv("RADAR_HEALTH_TOKEN",secret);
 const base="https://stock-research-radar.jameswaweru377.workers.dev",headers={"x-radar-health-token":secret,accept:"text/html"};
 try{
  for(const path of ["/","/market-analysis?page=10","/market-analysis?q=NVDA","/market-analysis?mode=after-hours","/portfolio","/chart/NVDA","/stocks/NVDA","/market-movers"]){
   const response=await proxy(new NextRequest(base+path,{headers}));expect(response.headers.get("x-middleware-next")).toBe("1");expect(response.headers.get("cache-control")).toContain("no-store");
  }
  expect(healthShellAuthorized(new Request(base+"/api/account",{headers}))).toBe(false);
  for(const path of ["/api/market-movers","/api/studio","/account","/portfolio?symbol=NVDA","/chart/AAPL","/stocks/AAPL","/api/market/chart-map","/market-analysis?q=NVDA&extra=1","/market-analysis?page=11"]){
   expect((await proxy(new NextRequest(base+path,{headers}))).headers.get("x-middleware-next")).not.toBe("1");
  }
  expect((await proxy(new NextRequest(base+"/portfolio",{headers,method:"POST"}))).headers.get("x-middleware-next")).not.toBe("1");
  expect((await proxy(new NextRequest(base+"/portfolio",{headers:{...headers,rsc:"1"}}))).headers.get("x-middleware-next")).not.toBe("1");
 }finally{vi.unstubAllEnvs();}
});

describe("private mode fails closed in production",()=>{
 afterEach(()=>vi.unstubAllEnvs());
 const base="https://stock-research-radar.jameswaweru377.workers.dev";
 it.each([undefined,"","false","True","ture"])("returns 503 when the flag is %j",async flag=>{
  vi.stubEnv("NODE_ENV","production");
  if(flag!==undefined)vi.stubEnv("RADAR_PRIVATE_SITE_ENABLED",flag);else vi.stubEnv("RADAR_PRIVATE_SITE_ENABLED","");
  for(const path of ["/","/api/market/quotes?symbols=AAPL","/login"]){
   const response=await proxy(new NextRequest(base+path));
   expect(response.status).toBe(503);expect(response.headers.get("cache-control")).toContain("no-store");
  }
  expect((await proxy(new NextRequest(base+"/api/studio/cron"))).headers.get("x-middleware-next")).toBe("1");
 });
 it("allows an explicit demo mode and non-production runs",async()=>{
  vi.stubEnv("NODE_ENV","production");vi.stubEnv("RADAR_PRIVATE_SITE_ENABLED","");vi.stubEnv("RADAR_DEMO_MODE","true");
  expect((await proxy(new NextRequest(base+"/"))).headers.get("x-middleware-next")).toBe("1");
  vi.stubEnv("RADAR_DEMO_MODE","");vi.stubEnv("NODE_ENV","development");
  expect((await proxy(new NextRequest(base+"/"))).headers.get("x-middleware-next")).toBe("1");
 });
});
it("permits only the exact boolean-only market probe, not real market APIs",async()=>{
 const token="synthetic-health-token-abcdefghijklmnopqrstuvwxyz";vi.stubEnv("RADAR_PRIVATE_SITE_ENABLED","true");vi.stubEnv("RADAR_HEALTH_TOKEN",token);
 const base="https://stock-research-radar.jameswaweru377.workers.dev",headers={"x-radar-health-token":token,accept:"application/json"};
 try{
  expect((await proxy(new NextRequest(base+"/api/health/market",{headers}))).headers.get("x-middleware-next")).toBe("1");
  for(const path of ["/api/health/market?symbol=AAPL","/api/market/quotes?symbols=NVDA","/api/market/chart?symbol=NVDA"])expect((await proxy(new NextRequest(base+path,{headers}))).status).toBe(401);
 }finally{vi.unstubAllEnvs();}
});

it("lets only the token-carrying cron calls past the private gate", () => {
  const req = (url: string, method: string, auth?: string) => new NextRequest(url, { method, headers: auth ? { authorization: auth } : {} });
  const token = "Bearer " + "a".repeat(64);
  expect(bearerJob(req("https://x.dev/api/studio?refresh=1", "GET", token))).toBe(true);
  expect(bearerJob(req("https://x.dev/api/studio", "GET", token))).toBe(false);
  expect(bearerJob(req("https://x.dev/api/studio?refresh=1", "GET"))).toBe(false);
  expect(bearerJob(req("https://x.dev/api/market/forward-test", "POST", token))).toBe(true);
  expect(bearerJob(req("https://x.dev/api/market/forward-test", "GET", token))).toBe(false);
  expect(bearerJob(req("https://x.dev/api/account", "GET", token))).toBe(false);
});

describe("app bearer requests",()=>{
 const base="https://stock-research-radar.jameswaweru377.workers.dev",owner="00000000-0000-4000-8000-000000000001";
 const user=(id=owner)=>({id,email:"owner@example.test",role:"authenticated",is_anonymous:false,email_confirmed_at:"2026-01-01T00:00:00Z",factors:[]});
 const auth=vi.fn<(token:string|null)=>Response>();
 const call=(path:string,authorization:string,extra:Record<string,string>={},method="GET")=>proxy(new NextRequest(base+path,{method,headers:{authorization,...extra}}));
 const forwarded=(response:Response,name:string)=>response.headers.get("x-middleware-request-"+name);
 beforeEach(()=>{
  vi.stubEnv("RADAR_PRIVATE_SITE_ENABLED","true");vi.stubEnv("RADAR_INVESTMENT_OWNER_ID",owner);
  vi.stubEnv("SUPABASE_URL","https://abcdefghijklmnopqrst.supabase.co");vi.stubEnv("SUPABASE_PUBLISHABLE_KEY","sb_publishable_abcdefghijklmnopqrstuvwxyz");
  auth.mockReset();
  vi.stubGlobal("fetch",vi.fn(async(_url:string,init:RequestInit)=>auth(new Headers(init.headers).get("authorization"))));
 });
 afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
 const refused=async(response:Response,status:number)=>{
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({error:expect.any(String)});
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(response.headers.get("cache-control")).toContain("no-store");
 };
 it.each(["GET","POST"])("forwards a verified owner's %s as a same-origin signed-in request",async method=>{
  auth.mockImplementation(token=>token==="Bearer a.b.c"?Response.json(user()):new Response(null,{status:401}));
  const response=await call("/api/account","Bearer a.b.c",{cookie:"other=1; "+accessCookie+"=x.y.z",origin:"https://evil.test","sec-fetch-site":"cross-site","content-type":"application/json"},method);
  expect(response.headers.get("x-middleware-next")).toBe("1");
  expect(forwarded(response,"cookie")).toBe(accessCookie+"=a.b.c");
  expect(forwarded(response,"origin")).toBe(base);
  expect(forwarded(response,"content-type")).toBe("application/json");
  const kept=response.headers.get("x-middleware-override-headers")!.split(",");
  expect(kept).not.toContain("sec-fetch-site");
  expect(kept).not.toContain("authorization");
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(response.headers.get("cache-control")).toContain("no-store");
 });
 it("refuses a bad bearer token even with a valid owner cookie",async()=>{
  auth.mockImplementation(token=>token==="Bearer x.y.z"?Response.json(user()):new Response(null,{status:401}));
  await refused(await call("/api/account","Bearer a.b.c",{cookie:accessCookie+"=x.y.z"}),401);
 });
 it("refuses a verified user who is not the owner",async()=>{
  auth.mockReturnValue(Response.json(user("00000000-0000-4000-8000-000000000002")));
  await refused(await call("/api/market/quotes?symbols=NVDA","Bearer a.b.c"),401);
 });
 it.each(["Bearer ","Bearer not-a-token","Bearer a.b.c d","bearer nope","Bearer "+"a".repeat(64)])("refuses %j without asking Supabase",async value=>{
  await refused(await call("/api/account",value,{cookie:accessCookie+"=x.y.z"}),401);
  expect(fetch).not.toHaveBeenCalled();
 });
 it("answers 503 when Supabase is unavailable",async()=>{
  auth.mockReturnValue(new Response(null,{status:500}));
  await refused(await call("/api/account","Bearer a.b.c"),503);
 });
 it.each([["GET","/api/studio/workflow"],["GET","/api/studio/momentum-cron"],["GET","/api/studio?refresh=1"],["POST","/api/market/forward-test"],["POST","/api/market/forward-movers"]])("leaves the scheduled job %s %s untouched",async(method,path)=>{
  const response=await call(path,"Bearer "+"a".repeat(64),{},method);
  expect(response.headers.get("x-middleware-next")).toBe("1");
  expect(response.headers.get("x-middleware-override-headers")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
 });
 it("ignores bearer tokens on pages",async()=>{
  const response=await call("/","Bearer a.b.c");
  expect(response.headers.get("location")).toBe(base+"/login");
  expect(fetch).not.toHaveBeenCalled();
 });
});
