import {expect,it} from "vitest";
import {routes} from "./production-health.mjs";
import {compareHealthReports,parseHealthReport} from "./compare-production-health.mjs";
function fixture(ms,probeMs,failed=false){
 const pages=[1,2,3].flatMap(pass=>routes.map(path=>({path,pass,ms,ok:!failed||path!=="/"})));
 return [{warmup:true,path:"/",ms:3000},...pages,{path:"/api/health/market",pass:1,ms:probeMs,ok:true},{requests:55,failed:0}].map(row=>JSON.stringify(row)).join("\n");
}
it("compares identical page sets and separates cold starts and provider probes",()=>{
 const report=compareHealthReports([parseHealthReport(fixture(1000,800,true)),parseHealthReport(fixture(1000,1000))],parseHealthReport(fixture(750,6000)));
 expect(report.pages.before.requests).toBe(108);expect(report.pages.before.failed).toBe(3);
 expect(report.pages.after.requests).toBe(54);expect(report.pages.after.failed).toBe(0);
 expect(report.pages.reductionPercent).toEqual({average:25,p50:25,p95:25});
 expect(report.marketProbe).toEqual({beforeMs:[800,1000],afterMs:6000,beforeFailures:0,afterOk:true});
 expect(report.routes).toHaveLength(18);expect(report.warmup.afterMs).toBe(3000);
});
it("rejects missing or duplicated route samples",()=>{
 const lines=fixture(500,300).split("\n");
 expect(()=>parseHealthReport(lines.filter((_,i)=>i!==2).join("\n"))).toThrow("Incomplete");
 expect(()=>parseHealthReport([...lines,lines[2]].join("\n"))).toThrow("Duplicate");
});
