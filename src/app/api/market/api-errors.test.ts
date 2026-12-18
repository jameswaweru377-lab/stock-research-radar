import {afterEach,beforeEach,expect,it,vi} from "vitest";
const {provider}=vi.hoisted(()=>({provider:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled:()=>true,ownerFor:async()=>({id:"owner"}),accessCookie:"radar-access"}));
vi.mock("@/lib/market/alpaca",()=>({getAlpacaSnapshots:provider}));
vi.mock("@/lib/history-feed",()=>({parseHistoryQuery:()=>({symbol:"NVDA",start:"2025-01-01",end:"2025-01-02"}),getAlpacaHistory:provider}));
vi.mock("@/lib/market/overview-history.server",()=>({getOverviewHistory:provider,validOverviewSession:()=>true}));
vi.mock("@/lib/market/chart-history-page.server",()=>({getChartHistoryPage:provider,ChartHistoryError:class extends Error{status=429;}}));
vi.mock("@/lib/market/extended-hours.server",()=>({getExtendedHours:provider}));
vi.mock("@/lib/studio/market-session",()=>({lastCompletedSipSession:()=>"2026-12-04"}));
vi.mock("@/lib/market/chart-history-page",()=>({historyPageBounds:()=>({})}));
vi.mock("@/lib/market/crypto-market",()=>({validCryptoPair:()=>false}));
vi.mock("@/lib/market/extended-hours",()=>({extendedHoursWindow:()=>({})}));
vi.mock("../../../lib/market/ai-strategies",()=>({runAiStrategies:provider,runVideoTest:provider}));
import {GET as history} from "./history/route";
import {GET as snapshot} from "./chart-snapshot/route";
import {GET as overview} from "./overview-history/route";
import {GET as older} from "./chart-history/route";
import {GET as extended} from "./extended-hours/route";
import {GET as longHistory} from "./long-history-test/route";
beforeEach(()=>{provider.mockImplementation(()=>{throw new Error("private diagnostic marker");});});
afterEach(()=>{vi.restoreAllMocks();vi.resetAllMocks();});
it.each([
 ["history",history,"?symbol=NVDA","HISTORY_UNAVAILABLE",503],
 ["chart-snapshot",snapshot,"?symbol=NVDA","CHART_SNAPSHOT_UNAVAILABLE",503],
 ["overview-history",overview,"?symbol=NVDA&session=2026-12-04","OVERVIEW_HISTORY_UNAVAILABLE",503],
 ["chart-history",older,"?symbol=NVDA&before=2025-12-01T00:00:00Z","CHART_HISTORY_UNAVAILABLE",503],
 ["extended-hours",extended,"?symbol=NVDA&session=2026-12-04","EXTENDED_HISTORY_UNAVAILABLE",503],
 ["long-history-test",longHistory,"","LONG_HISTORY_UNAVAILABLE",500],
] as const)("sanitizes the %s provider exception",async(path,handler,query,code,status)=>{
 const log=vi.spyOn(console,"error").mockImplementation(()=>{});
 const response=await handler(new Request("https://example.test/api/market/"+path+query,{headers:{cookie:"radar-access=owner-fixture"}}));
 expect(response.status).toBe(status);expect(await response.json()).toMatchObject({status:"unavailable",code,reason:"Market data is temporarily unavailable. Try again later."});
 expect(log).toHaveBeenCalledWith("[market-api]",code,"private diagnostic marker");
});
