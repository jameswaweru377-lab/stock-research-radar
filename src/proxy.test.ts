import {afterEach,describe,expect,it,vi} from "vitest";
import {NextRequest} from "next/server";
import {proxy} from "./proxy";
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
