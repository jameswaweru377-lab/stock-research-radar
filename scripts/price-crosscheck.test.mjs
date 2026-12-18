import {expect,it} from "vitest";
import {comparePrices,parseStooq,runCrossCheck} from "./price-crosscheck.mjs";
it("compares on the newest date both sources have and flags only real gaps",()=>{
 const alpaca={A:[{t:"2026-12-16T05:00:00Z",c:100},{t:"2026-12-17T05:00:00Z",c:110}],B:[{t:"2026-12-17T05:00:00Z",c:100}],C:[{t:"2026-12-17T05:00:00Z",c:50}],D:[{t:"2026-12-17T05:00:00Z",c:Number.NaN}]};
 const stooq={A:[{date:"2026-12-16",close:100},{date:"2026-12-17",close:110.2}],B:[{date:"2026-12-17",close:103}],C:[],D:[{date:"2026-12-17",close:10}]};
 const out=Object.fromEntries(comparePrices(alpaca,stooq).map(r=>[r.symbol,r]));
 expect(out.A).toMatchObject({date:"2026-12-17",status:"ok"});
 expect(out.B).toMatchObject({status:"mismatch"});
 expect(out.C.status).toBe("missing");expect(out.D.status).toBe("missing");
});
it("reads a Stooq daily CSV and ignores error text",()=>{
 expect(parseStooq("Date,Open,High,Low,Close,Volume\n2026-12-17,1,2,0.5,1.5,100\n")).toEqual([{date:"2026-12-17",close:1.5}]);
 expect(parseStooq("No data")).toEqual([]);
});
it("treats an unreachable second source as missing, not as a price mismatch",async()=>{
 const fetcher=async url=>String(url).includes("alpaca")?Response.json({bars:{SPY:[{t:"2026-12-17T05:00:00Z",c:700}]}}):Promise.reject(new Error("down"));
 const {summary}=await runCrossCheck({fetcher,key:"k",secret:"s",log:()=>{},pause:0});
 expect(summary.mismatched).toBe(0);expect(summary.compared).toBe(0);
});
