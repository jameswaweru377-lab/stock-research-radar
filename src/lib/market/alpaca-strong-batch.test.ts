import { expect,it,vi } from "vitest";
import {getAlpacaRegularSnapshotBatch,getAlpacaSnapshots} from "./alpaca";

it("keeps the public cap and uses at most one existing IEX batch plus one targeted SIP fill",async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-21T19:00:00Z"));
 vi.stubEnv("ALPACA_API_KEY","test-key");vi.stubEnv("ALPACA_API_SECRET","test-secret");
 const prior={t:"2026-12-18T05:00:00Z",c:100};
 const calls:{feed:string;symbols:string}[]=[];
 const fetcher=vi.fn(async(input:URL)=>{
  const feed=input.searchParams.get("feed")!;
  calls.push({feed,symbols:input.searchParams.get("symbols")!});
  return feed==="iex"?Response.json({AAA:{latestTrade:{t:"2026-12-21T18:59:00Z",p:108},prevDailyBar:prior},
    BBB:{latestTrade:{t:"2026-12-21T18:30:00Z",p:107},prevDailyBar:prior}}):
    Response.json({BBB:{latestTrade:{t:"2026-12-21T18:44:00Z",p:106},prevDailyBar:prior}});
 });
 vi.stubGlobal("fetch",fetcher);
 try{
  const batch=["AAA","BBB",...Array.from({length:29},(_,i)=>"S"+i)];
  await expect(getAlpacaSnapshots(batch)).rejects.toThrow("Invalid");
  const quotes=await getAlpacaRegularSnapshotBatch(batch);
  expect(calls).toEqual([{feed:"iex",symbols:batch.join(",")},{feed:"delayed_sip",symbols:batch.slice(1).join(",")}]);
  expect(quotes.AAA.feed).toBe("iex");expect(quotes.BBB.feed).toBe("delayed_sip");
  vi.setSystemTime(new Date("2026-12-21T21:01:00Z"));
  expect(await getAlpacaRegularSnapshotBatch(batch)).toEqual({});
  expect(fetcher).toHaveBeenCalledTimes(2);
 }finally{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.useRealTimers();}
});

it("does not immediately retry a provider rate limit with a second large batch",async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-21T19:00:00Z"));
 vi.stubEnv("ALPACA_API_KEY","test-key");vi.stubEnv("ALPACA_API_SECRET","test-secret");
 const fetcher=vi.fn(async()=>new Response(null,{status:429}));vi.stubGlobal("fetch",fetcher);
 try{await expect(getAlpacaRegularSnapshotBatch(["AAA"])).rejects.toThrow("429");expect(fetcher).toHaveBeenCalledTimes(1);}
 finally{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.useRealTimers();}
});
