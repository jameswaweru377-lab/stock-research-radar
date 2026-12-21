import {afterEach,beforeEach,expect,it,vi} from "vitest";
const {quote,chart,listing,prices,jobs,sec,fx}=vi.hoisted(()=>({quote:vi.fn(),chart:vi.fn(),listing:vi.fn(),prices:vi.fn(),jobs:vi.fn(),sec:vi.fn(),fx:vi.fn()}));
vi.mock("../../../../lib/market/alpaca",()=>({getAlpacaSnapshots:quote}));
vi.mock("../../../../lib/market/overview-history.server",()=>({getOverviewHistory:chart}));
vi.mock("../../../../lib/market/listing-snapshot.server",()=>({readListingPage:listing}));
vi.mock("../../../../lib/market/price-crosscheck.server",()=>({runPriceCrossCheck:prices}));
vi.mock("../../../../lib/data-freshness.server",()=>({backgroundJobsHealthy:jobs,secFiguresFresh:sec,exchangeRateFresh:fx}));
import {GET} from "./route";
const token="synthetic-health-token-abcdefghijklmnopqrstuvwxyz";
const url="https://example.test/api/health/market";
const auth={accept:"application/json","x-radar-health-token":token};
beforeEach(()=>{
 vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-12-06T12:00:00Z"));
 vi.stubEnv("RADAR_PRIVATE_SITE_ENABLED","true");vi.stubEnv("RADAR_HEALTH_TOKEN",token);
 quote.mockResolvedValue({NVDA:{symbol:"NVDA",price:100,asOf:"2026-12-04T20:00:00Z"}});
 chart.mockResolvedValue({status:"ok",symbol:"NVDA",session:"2026-12-04",bars:[{close:100,timestamp:"2026-12-04T20:00:00Z"}]});
 listing.mockResolvedValue({session:"2026-12-04",rows:[{symbol:"NVDA",session:{date:"2026-12-04",close:100}}]});
 prices.mockResolvedValue({state:"checked",mismatches:[]});
 jobs.mockResolvedValue(true);sec.mockResolvedValue(true);fx.mockResolvedValue(true);
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.resetAllMocks();});
it("requires the fixed probe credential and never queries data for unauthorized or arbitrary paths",async()=>{
 for(const request of [new Request(url),new Request(url+"?symbol=AAPL",{headers:auth}),new Request(url,{headers:{...auth,cookie:"owner=unexpected"}})]){const response=await GET(request);expect(response.status).toBe(401);expect(response.headers.get("Server-Timing")).toBeNull();}
 expect(quote).not.toHaveBeenCalled();expect(chart).not.toHaveBeenCalled();expect(listing).not.toHaveBeenCalled();
});
it("checks actual observations and returns only booleans",async()=>{
 const response=await GET(new Request(url,{headers:auth}));
 expect(response.status).toBe(200);expect(await response.json()).toEqual({status:"ok",checks:{quote:true,chart:true,listingSearch:true,priceAgreement:true,backgroundJobs:true,secFigures:true,exchangeRate:true}});
 expect(response.headers.get("Server-Timing")).toMatch(/^quote;dur=\d+, chart;dur=\d+, listingSearch;dur=\d+, priceAgreement;dur=\d+, backgroundJobs;dur=\d+, secFigures;dur=\d+, exchangeRate;dur=\d+$/);
 expect(quote).toHaveBeenCalledWith(["NVDA"],undefined,{forceProvider:true});expect(chart).toHaveBeenCalledWith("NVDA","intraday","2026-12-04");expect(listing).toHaveBeenCalledWith("NVDA",1);
});
it("fails when the provider returns empty bars, bad price or a missing listing despite successful reads",async()=>{
 quote.mockResolvedValue({NVDA:{symbol:"NVDA",price:0,asOf:"2026-12-04T20:00:00Z"}});
 chart.mockResolvedValue({status:"ok",symbol:"NVDA",session:"2026-12-04",bars:[]});
 listing.mockResolvedValue({session:"2026-12-04",rows:[]});
 const response=await GET(new Request(url,{headers:auth}));
 expect(response.status).toBe(503);expect(await response.json()).toEqual({status:"unavailable",checks:{quote:false,chart:false,listingSearch:false,priceAgreement:true,backgroundJobs:true,secFigures:true,exchangeRate:true}});
});
it("fails when a second price source disagrees, without exposing prices",async()=>{
 prices.mockResolvedValue({state:"checked",mismatches:[{symbol:"AAPL",status:"mismatch",siteClose:100,otherClose:50,differencePercent:-50,reason:"split"}]});
 const response=await GET(new Request(url,{headers:auth}));
 const body=await response.json();
 expect(response.status).toBe(503);expect(body).toEqual({status:"unavailable",checks:{quote:true,chart:true,listingSearch:true,priceAgreement:false,backgroundJobs:true,secFigures:true,exchangeRate:true}});
 expect(JSON.stringify(body)).not.toContain("AAPL");
});
it("passes the price check when it is off or still waiting",async()=>{
 for(const state of ["off","waiting"]){
  prices.mockResolvedValue({state,mismatches:[]});
  expect((await GET(new Request(url,{headers:auth}))).status).toBe(200);
 }
});
it("fails when a job has a problem, the SEC figures are old or the exchange rate is stale or unreadable",async()=>{
 jobs.mockResolvedValue(false);sec.mockResolvedValue(false);fx.mockRejectedValue(Error("FX provider unavailable"));
 const response=await GET(new Request(url,{headers:auth}));
 expect(response.status).toBe(503);
 expect((await response.json()).checks).toEqual({quote:true,chart:true,listingSearch:true,priceAgreement:true,backgroundJobs:false,secFigures:false,exchangeRate:false});
});

it("keeps the bounded price-agreement deadline visible without changing the boolean contract",async()=>{
 vi.useRealTimers();
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-06T12:00:00Z"));
 prices.mockReturnValue(new Promise(()=>{}));
 const pending=GET(new Request(url,{headers:auth}));
 await vi.advanceTimersByTimeAsync(5000);
 const response=await pending;
 expect(response.status).toBe(200);
 expect((await response.json()).checks.priceAgreement).toBe(true);
 expect(response.headers.get("Server-Timing")).toMatch(/priceAgreement;dur=\d+;desc="deadline"/);
 expect(vi.getTimerCount()).toBe(0);
});
it("clears the unused price-agreement timeout after a completed check",async()=>{
 vi.useRealTimers();
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-06T12:00:00Z"));
 const response=await GET(new Request(url,{headers:auth}));
 expect(response.status).toBe(200);
 expect(response.headers.get("Server-Timing")).not.toContain("deadline");
 expect(vi.getTimerCount()).toBe(0);
});
