import {describe,it,expect,vi} from "vitest";
import {collectNewsUsage} from "./news-usage-worker";
import {recordNewsUsage,type UsageCounter} from "./news-usage";
import {createNewsProvider} from "./news";
import {fetchFinnhubCategory} from "./finnhub-evidence-server";
const now=new Date("2026-12-20T19:00:00Z");
const context=()=>{const tasks:Promise<unknown>[]=[];return {tasks,ctx:{waitUntil:(p:Promise<unknown>)=>{tasks.push(p);}}};};
describe("Worker news usage collection",()=>{
 it("batches actual provider attempts and cache reuse, not repeated requests",async()=>{
  const {ctx,tasks}=context(),write=vi.fn<(rows:UsageCounter[])=>Promise<boolean>>().mockResolvedValue(true);
  const fetcher=vi.fn(async()=>new Response(JSON.stringify({news:[]}))) as unknown as typeof fetch;
  const news=createNewsProvider(fetcher,()=>({key:"fake",secret:"fake"}));
  await collectNewsUsage(ctx,write,async()=>{
   await news(["NVDA"],now);await news(["NVDA"],now);
   const env={RADAR_PRIVATE_SITE_ENABLED:"true",RADAR_FINNHUB_ENABLED:"true",RADAR_FINNHUB_EVIDENCE_ENABLED:"true",FINNHUB_API_KEY:"fakekey123"};
   await fetchFinnhubCategory("company-news","NVDA",{env,now,reserve:async()=>false,fetcher});
  });
  await Promise.all(tasks);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(write).toHaveBeenCalledExactlyOnceWith(expect.arrayContaining([
   {source:"alpaca",metric:"requests",count:1},{source:"alpaca",metric:"cacheHits",count:1},{source:"finnhub",metric:"quotaBlocked",count:1}
  ]));
  expect(write.mock.calls[0][0]).not.toContainEqual({source:"finnhub",metric:"requests",count:1});
 });
 it("isolates concurrent requests and does not fail the response if telemetry fails",async()=>{
  const a=context(),b=context(),wa=vi.fn<(rows:UsageCounter[])=>Promise<boolean>>().mockResolvedValue(false),wb=vi.fn<(rows:UsageCounter[])=>Promise<boolean>>().mockResolvedValue(true);
  const result=await Promise.all([
   collectNewsUsage(a.ctx,wa,async()=>{recordNewsUsage("today",{evaluations:1});await Promise.resolve();recordNewsUsage("today",{fallbackSkipped:1});return "a";}),
   collectNewsUsage(b.ctx,wb,async()=>{recordNewsUsage("stock",{screened:8});return "b";}),
  ]);
  await Promise.all([...a.tasks,...b.tasks]);
  expect(result).toEqual(["a","b"]);
  expect(wa).toHaveBeenCalledExactlyOnceWith([{source:"today",metric:"evaluations",count:1},{source:"today",metric:"fallbackSkipped",count:1}]);
  expect(wb).toHaveBeenCalledExactlyOnceWith([{source:"stock",metric:"screened",count:8}]);
 });
});
