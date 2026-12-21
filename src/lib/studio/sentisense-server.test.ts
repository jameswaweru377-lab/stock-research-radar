import {afterEach,beforeEach,expect,it,vi} from "vitest";
// Synthetic SentiSense payloads only.
const {fetchMock}=vi.hoisted(()=>({fetchMock:vi.fn()}));
vi.mock("next/cache",()=>({unstable_cache:(fn:(...a:unknown[])=>unknown)=>fn}));
vi.mock("./daily-report-server",()=>({dailyReportConfig:()=>({url:"https://db.example.test",publishableKey:"k",token:"t"})}));
vi.mock("../history-feed",()=>({getAlpacaHistory:vi.fn(async()=>[])}));
vi.mock("../fetch-without-redirect",()=>({fetchWithoutRedirect:fetchMock}));
import {ownerAnalystAccuracy,ownerPriceTargets} from "./sentisense-server";

const json=(body:unknown)=>new Response(JSON.stringify(body),{headers:{"content-type":"application/json"}});
beforeEach(()=>{
 vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-12-21T12:00:00Z"));
 vi.stubEnv("RADAR_PRIVATE_SITE_ENABLED","true");vi.stubEnv("RADAR_SENTISENSE_ENABLED","true");vi.stubEnv("SENTISENSE_API_KEY","ss_live_abcdefghijkl");
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();fetchMock.mockReset();});

it("records when the price targets were fetched, apart from SentiSense's own date",async()=>{
 fetchMock.mockImplementation(async(url:string)=>url.includes("radar_sentisense_reserve")?json(true)
  :json({data:{ticker:"AAPL",targetLow:100,targetMean:150,targetHigh:200,numberOfAnalysts:12,updatedAt:"2026-11-01T00:00:00Z",currentPrice:140}}));
 const band=await ownerPriceTargets("AAPL");
 expect(band).toMatchObject({mean:150,asOf:"2026-11-01T00:00:00.000Z",retrievedAt:"2026-12-21T12:00:00.000Z"});
});
it("returns no fetch time when nothing was fetched",async()=>{
 vi.stubEnv("RADAR_SENTISENSE_ENABLED","false");
 expect(await ownerAnalystAccuracy("AAPL")).toEqual({retrievedAt:null,analysts:[]});
 expect(await ownerPriceTargets("AAPL")).toBeNull();
 expect(fetchMock).not.toHaveBeenCalled();
});
it("stamps named-analyst results with the time the reports were fetched",async()=>{
 fetchMock.mockImplementation(async(url:string)=>url.includes("radar_sentisense_reserve")?json(true)
  :url.endsWith("/coverage")?json({data:{ticker:"AAPL",coverage:[{analysts:[{slug:"jane-doe",name:"Jane Doe"}]}]}})
  :json({data:[]}));
 const result=await ownerAnalystAccuracy("AAPL");
 expect(result).toMatchObject({retrievedAt:"2026-12-21T12:00:00.000Z",analysts:[{slug:"jane-doe",calls:0}]});
});
