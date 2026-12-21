import {expect,it,vi} from "vitest";
import {routes,runHealth} from "./production-health.mjs";
it("checks all 18 routes three times and fails for non-200, 1102, missing snapshot and slow pages",async()=>{
 let n=0,time=0;const fetcher=vi.fn(async(url)=>{n++;if(n===1)return new Response("login",{status:302});if(n===2)return new Response("Error 1102");if(n===3)return new Response("Completed-session snapshot unavailable");if(n===4)time+=2100;else time+=50;return url.pathname==="/api/health/market"?Response.json({status:"ok",checks:{quote:true,chart:true,listingSearch:true,priceAgreement:true,backgroundJobs:true,secFigures:true,exchangeRate:true}}):new Response("OK");});
 const {summary,results}=await runHealth({fetcher,clock:()=>time,log:()=>{},warmup:false});expect(routes).toHaveLength(18);expect(summary.requests).toBe(55);expect(summary.failed).toBe(4);expect(results.slice(0,4).map(r=>r.reason)).toEqual(["HTTP 302","Cloudflare 1102/resource limits","Listing snapshot unavailable","Latency >2s"]);
});
it("visits the home page once before timing, so a slow first start is reported but not counted as a failure",async()=>{
 let n=0,time=0;const fetcher=vi.fn(async(url)=>{n++;time+=n===1?4000:50;return url.pathname==="/api/health/market"?Response.json({status:"ok",checks:{quote:true,chart:true,listingSearch:true,priceAgreement:true,backgroundJobs:true,secFigures:true,exchangeRate:true}}):new Response("OK");});
 const {summary}=await runHealth({fetcher,clock:()=>time,log:()=>{}});
 expect(fetcher).toHaveBeenCalledTimes(56);expect(summary.requests).toBe(55);expect(summary.failed).toBe(0);expect(summary.warmupMs).toBe(4000);
});

it("fails the data probe even if the HTML pages and JSON response have HTTP 200",async()=>{
 const fetcher=vi.fn(async(url)=>url.pathname==="/api/health/market"?Response.json({status:"ok",checks:{quote:true,chart:false,listingSearch:false}}):new Response("OK"));
 const {summary,results}=await runHealth({fetcher,log:()=>{},warmup:false,token:"fixture"});
 expect(summary.failed).toBe(1);expect(results.at(-1).reason).toContain("chart, listingSearch");
});
