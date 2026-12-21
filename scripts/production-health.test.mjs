import {expect,it,vi} from "vitest";
import {routes,runHealth,parseProbeTiming,summarizePages} from "./production-health.mjs";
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

it("reports page-only metrics separately from the slow provider probe without issuing extra requests",async()=>{
 let time=0;
 const fetcher=vi.fn(async(url)=>{
  const probe=url.pathname==="/api/health/market";
  time+=probe?6000:100;
  return probe?Response.json({status:"ok",checks:{quote:true,chart:true,listingSearch:true,priceAgreement:true,backgroundJobs:true,secFigures:true,exchangeRate:true}},{headers:{"Server-Timing":'quote;dur=30, priceAgreement;dur=5000;desc="deadline", unknown;dur=99'}}):new Response("OK");
 });
 const {summary,results}=await runHealth({fetcher,clock:()=>time,log:()=>{},warmup:false});
 expect(fetcher).toHaveBeenCalledTimes(55);
 expect(summary.pages).toEqual({requests:54,failed:0,averageMs:100,p50Ms:100,p95Ms:100,maxMs:100});
 expect(summary.marketProbeMs).toBe(6000);expect(summary.failed).toBe(0);
 expect(results.at(-1)).toMatchObject({timingsMs:{quote:30,priceAgreement:5000},priceAgreementDeadline:true});
});
it("accepts only known bounded duration metadata",()=>{
 expect(parseProbeTiming('quote;dur=10, quote;dur=15, bad;dur=20, chart;dur=-1, listingSearch;dur=120001, exchangeRate;dur=2.5, backgroundJobs;dur=30;desc="deadline"')).toEqual({timingsMs:{quote:10,exchangeRate:2.5,backgroundJobs:30},priceAgreementDeadline:false});
 expect(parseProbeTiming(null)).toEqual({timingsMs:{},priceAgreementDeadline:false});
});
it("includes timeout observations and excludes non-page requests from page latency statistics",()=>{
 expect(summarizePages([{path:"/",ms:100,ok:true},{path:"/",ms:2000,ok:false},{path:"/api/health/market",ms:9000,ok:true},{path:"/",warmup:true,ms:8000,ok:true}])).toEqual({requests:2,failed:1,averageMs:1050,p50Ms:100,p95Ms:2000,maxMs:2000});
});
