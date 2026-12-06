import { expect,it } from "vitest";
import { completed24h,cryptoRiskText } from "./crypto-symbol-overview";
import { companyLogoUrls } from "./company-logo";
import type { ChartBar } from "../lib/market/chart-intervals";
it("requires a complete closed 24 hour window before reporting volume",()=>{
 const end=Date.parse("2026-12-06T12:00:00Z");
 const bars:ChartBar[]=Array.from({length:24},(_,i)=>({timestamp:new Date(end-(24-i)*3600000).toISOString(),open:10,close:10,high:11,low:9,volume:2}));
 expect(completed24h(bars,end,"1h")?.volume).toBe(48);
 expect(completed24h(bars.slice(1),end,"1h")).toBeNull();
});
it("uses the explicit crypto logo identifier and stock-only risk disclosure",()=>{
 expect(companyLogoUrls("BTC/USD","test","backup")).toEqual(["https://cdn.brandfetch.io/crypto/BTC?c=test"]);
 expect(cryptoRiskText).toMatch(/US stocks only/);
});
