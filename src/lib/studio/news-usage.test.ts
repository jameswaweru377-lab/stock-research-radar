import {describe,it,expect,vi} from "vitest";
import {addUsageCounters,usageCount,validateUsageSnapshot,type UsageCounter} from "./news-usage";
import {readNewsUsage,writeNewsUsage} from "./news-usage.server";
const config={url:"https://example.supabase.co",publishableKey:"test",token:"test"};
const snapshot={day:"2026-12-20",asOf:"2026-12-20T19:00:00Z",finnhub:{dayUsed:15,minuteUsed:2,dayLimit:100,minuteLimit:20},rows:[{day:"2026-12-20",source:"alpaca",metric:"requests",count:3,updatedAt:"2026-12-20T19:00:00Z"}]};
describe("news usage counters",()=>{
 it("aggregates only known nonnegative bounded counters without identity or article data",()=>{
  const m=new Map<string,UsageCounter>();
  addUsageCounters(m,"alpaca",{requests:1,errors:-1,examined:50});
  addUsageCounters(m,"alpaca",{requests:2,retained:2,cacheHits:0});
  expect([...m.values()]).toEqual([{source:"alpaca",metric:"requests",count:3},{source:"alpaca",metric:"examined",count:50},{source:"alpaca",metric:"retained",count:2}]);
 });
 it("distinguishes a recorded zero from missing coverage and rejects malformed or duplicated rows",()=>{
  const valid=validateUsageSnapshot(snapshot)!;
  expect(usageCount(valid,"alpaca","requests")).toBe(3);
  expect(usageCount(valid,"alpaca","errors")).toBe(0);
  expect(usageCount(valid,"finnhub","requests")).toBeNull();
  expect(validateUsageSnapshot({...snapshot,rows:[...snapshot.rows,...snapshot.rows]})).toBeNull();
  expect(validateUsageSnapshot({...snapshot,rows:[{...snapshot.rows[0],source:"private ticker"}]})).toBeNull();
  expect(validateUsageSnapshot({...snapshot,finnhub:{...snapshot.finnhub,dayUsed:101}})).toBeNull();
  expect(validateUsageSnapshot({...snapshot,rows:[{...snapshot.rows[0],day:"2025-12-20"}]})).toBeNull();
 });
 it("only accesses the telemetry RPC and fails closed on error",async()=>{
  const fetcher=vi.fn(async()=>new Response(JSON.stringify(snapshot))) as unknown as typeof fetch;
  expect(await readNewsUsage(config,fetcher)).toEqual(snapshot);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledWith(config.url+"/rest/v1/rpc/radar_news_usage_read",expect.objectContaining({method:"POST",cache:"no-store"}));
  const failed=vi.fn(async()=>new Response("",{status:503})) as unknown as typeof fetch;
  expect(await readNewsUsage(config,failed)).toBeNull();
  expect(await writeNewsUsage([{source:"alpaca",metric:"requests",count:1}],config,failed)).toBe(false);
 });
});
