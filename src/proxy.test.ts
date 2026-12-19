import {afterEach,describe,expect,it,vi} from "vitest";
import {NextRequest} from "next/server";
import {proxy,bearerJob} from "./proxy";
import {healthShellAuthorized} from "./lib/health-auth";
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
