import {describe,it,expect} from "vitest";
import {evaluatePriceAlerts,parsePriceAlerts,type PriceAlert} from "./chart-price-alerts";
const t=Date.parse("2026-12-04T15:00:00Z"),obs=(price:number,seconds:number,source="IEX")=>({price,asOf:new Date(t+seconds*1000).toISOString(),source});
const rule:PriceAlert={id:"1",symbol:"CCTG",level:12,direction:"above",createdAt:new Date(t).toISOString()};
describe("price alerts",()=>{
 it("arms from first trade and triggers once on a fresh crossing",()=>{const armed=evaluatePriceAlerts([rule],"CCTG",obs(11,1),t+1000);expect(armed[0].triggered).toBeUndefined();const hit=evaluatePriceAlerts(armed,"CCTG",obs(12,2),t+2000);expect(hit[0].triggered?.price).toBe(12);expect(evaluatePriceAlerts(hit,"CCTG",obs(13,3),t+3000)).toBe(hit);});
 it("ignores different instruments, stale, duplicate and pre-creation observations",()=>{const base=[rule];expect(evaluatePriceAlerts(base,"NVDA",obs(15,1),t+1000)).toBe(base);expect(evaluatePriceAlerts(base,"CCTG",obs(15,1),t+60000)).toBe(base);expect(evaluatePriceAlerts(base,"CCTG",obs(15,-1),t)).toBe(base);const armed=evaluatePriceAlerts(base,"CCTG",obs(11,1),t+1000);expect(evaluatePriceAlerts(armed,"CCTG",obs(13,1),t+1000)).toBe(armed);});
 it("does not infer a crossing through a gap or between feeds",()=>{const armed=evaluatePriceAlerts([rule],"CCTG",obs(11,1),t+1000);expect(evaluatePriceAlerts(armed,"CCTG",obs(13,40),t+40000)[0].triggered).toBeUndefined();expect(evaluatePriceAlerts(armed,"CCTG",obs(13,2,"other"),t+2000)[0].triggered).toBeUndefined();});
 it("respects downward direction and validates stored entries",()=>{const armed=evaluatePriceAlerts([{...rule,direction:"below"}],"CCTG",obs(13,1),t+1000);expect(evaluatePriceAlerts(armed,"CCTG",obs(11,2),t+2000)[0].triggered?.price).toBe(11);expect(parsePriceAlerts(JSON.stringify([rule,{...rule,level:-1}]))).toEqual([rule]);});
});
