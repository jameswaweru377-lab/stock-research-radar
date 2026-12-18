import {afterEach,beforeEach,expect,it,vi} from "vitest";
const {quote,chart,listing}=vi.hoisted(()=>({quote:vi.fn(),chart:vi.fn(),listing:vi.fn()}));
vi.mock("../../../../lib/market/alpaca",()=>({getAlpacaSnapshots:quote}));
vi.mock("../../../../lib/market/overview-history.server",()=>({getOverviewHistory:chart}));
vi.mock("../../../../lib/market/listing-snapshot.server",()=>({readListingPage:listing}));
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
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.resetAllMocks();});
it("requires the fixed probe credential and never queries data for unauthorized or arbitrary paths",async()=>{
 for(const request of [new Request(url),new Request(url+"?symbol=AAPL",{headers:auth}),new Request(url,{headers:{...auth,cookie:"owner=unexpected"}})])expect((await GET(request)).status).toBe(401);
 expect(quote).not.toHaveBeenCalled();expect(chart).not.toHaveBeenCalled();expect(listing).not.toHaveBeenCalled();
});
it("checks actual observations and returns only booleans",async()=>{
 const response=await GET(new Request(url,{headers:auth}));
 expect(response.status).toBe(200);expect(await response.json()).toEqual({status:"ok",checks:{quote:true,chart:true,listingSearch:true}});
 expect(quote).toHaveBeenCalledWith(["NVDA"]);expect(chart).toHaveBeenCalledWith("NVDA","intraday","2026-12-04");expect(listing).toHaveBeenCalledWith("NVDA",1);
});
it("fails when the provider returns empty bars, bad price or a missing listing despite successful reads",async()=>{
 quote.mockResolvedValue({NVDA:{symbol:"NVDA",price:0,asOf:"2026-12-04T20:00:00Z"}});
 chart.mockResolvedValue({status:"ok",symbol:"NVDA",session:"2026-12-04",bars:[]});
 listing.mockResolvedValue({session:"2026-12-04",rows:[]});
 const response=await GET(new Request(url,{headers:auth}));
 expect(response.status).toBe(503);expect(await response.json()).toEqual({status:"unavailable",checks:{quote:false,chart:false,listingSearch:false}});
});
