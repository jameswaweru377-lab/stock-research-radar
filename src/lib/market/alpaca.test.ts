import { describe, expect, it, vi } from "vitest";
import { getAlpacaSnapshots, normalizeAlpacaSnapshots, parseMarketSymbols, readAlpacaSnapshots, iexQuoteFarFromTrading } from "./alpaca";

describe("Alpaca IEX snapshot normalization", () => {
  it("uses the latest trade and preserves its source timestamp", () => {
    const quotes = normalizeAlpacaSnapshots({
      AAPL: { latestTrade: { p: 210, t: "2026-11-28T15:30:00Z" }, prevDailyBar: { c: 200, t: "2026-11-27T05:00:00Z" } },
    }, new Date("2026-11-30T16:00:00Z"));
    expect(quotes.AAPL).toMatchObject({ symbol: "AAPL", price: 210, previousClose: 200 });
    expect(quotes.AAPL.changePercent).toBeCloseTo(5, 8);
    expect(quotes.AAPL.asOf).toBe("2026-11-28T15:30:00Z");
  });
  it("gives no previous close or change when the previous bar is undated", () => {
    const quotes = normalizeAlpacaSnapshots({
      AAPL: { latestTrade: { p: 210, t: "2026-11-30T15:30:00Z" }, prevDailyBar: { c: 200 } },
    }, new Date("2026-11-30T16:00:00Z"));
    expect(quotes.AAPL).toMatchObject({ price: 210, previousClose: null, previousCloseAsOf: null, changePercent: null });
  });
  it("does not invent a quote when a snapshot has no valid latest trade", () => {
    expect(normalizeAlpacaSnapshots({
      AAPL: { prevDailyBar: { c: 200 } },
      MSFT: { latestTrade: { p: 0, t: "2026-11-28T15:30:00Z" } },
      TSLA: { latestTrade: { p: 300, t: "not-a-date" } },
    }, new Date("2026-11-30T16:00:00Z"))).toEqual({});
  });
  it("validates, normalizes and caps symbol batches to 30", () => {
    expect(parseMarketSymbols("aapl, MSFT,AAPL")).toEqual(["AAPL", "MSFT"]);
    expect(parseMarketSymbols("AAPL, bad symbol")).toBeNull();
    expect(parseMarketSymbols(Array.from({ length: 31 }, (_, i) => "S" + i).join(","))).toBeNull();
    expect(parseMarketSymbols(null)).toBeNull();
  });
});

it("preserves a provider previous-session bar timestamp without inventing one",()=>{
 const quotes=normalizeAlpacaSnapshots({
  AAPL:{latestTrade:{p:210,t:"2026-11-30T15:20:00Z"},prevDailyBar:{c:200,t:"2026-11-27T05:00:00Z"}},
  MSFT:{latestTrade:{p:300,t:"2026-11-30T15:20:00Z"},prevDailyBar:{c:290,t:"bad"}},
 }, new Date("2026-11-30T16:00:00Z"));
 expect(quotes.AAPL.previousCloseAsOf).toBe("2026-11-27T05:00:00Z");
 expect(quotes.MSFT.previousCloseAsOf).toBeNull();
});

describe("additional IEX market evidence (same snapshot)", () => {
  const now = new Date("2026-11-30T15:22:05Z");
  const trade = { p: 210, t: "2026-11-30T15:22:00Z", s: 18 };
  const minute = { t: "2026-11-30T15:21:00Z", o: 209, h: 211, l: 208, c: 210, v: 200, vw: 209.6, n: 10 };
  const daily = { ...minute, t: "2026-11-30T05:00:00Z", v: 10000 };
  const previous = { ...minute, t: "2026-11-27T05:00:00Z", c: 200, l: 199 };
  it("separates trade, bid/ask, raw minute and dated daily aggregates", () => {
    const quote = normalizeAlpacaSnapshots({
      AAPL: { latestTrade: trade, latestQuote: { t: "2026-11-30T15:21:59.123456789Z", bp: 209.9, ap: 210.1, bs: 13, as: 12 }, minuteBar: minute, dailyBar: daily, prevDailyBar: previous },
    }, now).AAPL.marketEvidence!;
    expect(quote).toMatchObject({ source: "Alpaca IEX snapshot", feed: "IEX", currency: "USD", retrievedAt: now.toISOString(), adjustmentMethod: "raw" });
    expect(quote.latestTrade).toMatchObject({ price: 210, size: 18, asOf: trade.t, session: "regular", status: "current" });
    expect(quote.latestQuote).toMatchObject({ bid: 209.9, ask: 210.1, bidSize: 13, askSize: 12, sizeUnit: "shares", asOf: "2026-11-30T15:21:59.123456789Z", session: "regular", status: "current" });
    expect(quote.latestQuote?.spread).toBeCloseTo(0.2);
    expect(quote.latestQuote?.spreadPercent).toBeCloseTo(0.2 / 210 * 100);
    expect(quote.minuteBar).toMatchObject({ asOf: minute.t, session: "regular", status: "current", open: 209, high: 211, low: 208, close: 210, volume: 200, vwap: 209.6, tradeCount: 10 });
    expect(quote.dailyBar).toMatchObject({ asOf: daily.t, session: "daily aggregate", status: "partial", volume: 10000 });
    expect(quote.previousDailyBar).toMatchObject({ asOf: previous.t, session: "daily aggregate", status: "historical", close: 200 });
  });
  it("does not revive a prior quote through a current trade, or label an extended trade regular", () => {
    const evidence = normalizeAlpacaSnapshots({ AAPL: {
      latestTrade: { ...trade, t: "2026-11-30T13:10:00Z" },
      latestQuote: { t: "2026-11-27T17:59:00Z", bp: 208, ap: 209, bs: 13, as: 12 },
      minuteBar: { ...minute, t: "2026-11-30T13:09:00Z" },
    } }, new Date("2026-11-30T13:10:05Z")).AAPL.marketEvidence!;
    expect(evidence.latestTrade).toMatchObject({ session: "pre-market", status: "current" });
    expect(evidence.latestQuote).toMatchObject({ session: "regular", status: "stale", asOf: "2026-11-27T17:59:00Z" });
    expect(evidence.minuteBar).toMatchObject({ session: "pre-market" });
    const earlyClose = normalizeAlpacaSnapshots({AAPL: {latestTrade: {...trade,t:"2026-11-27T19:00:00Z"}}}, new Date("2026-11-27T19:01:00Z")).AAPL.marketEvidence!;
    expect(earlyClose.latestTrade).toMatchObject({session:"after-hours",status:"current"});
  });
  it("rejects future timestamps, invalid bars and crossed spreads, keeps missing units unknown", () => {
    const quote = normalizeAlpacaSnapshots({
      AAPL: { latestTrade: { ...trade, s: -1 }, latestQuote: { t: trade.t, bp: 211, ap: 209, bs: -1, as: 1 }, minuteBar: { ...minute, h: 100 }, dailyBar: { ...daily, v: -1, vw: NaN, n: -1 }, prevDailyBar: { ...previous, t: daily.t } },
      MSFT: { latestTrade: { p: 100, t: "2026-11-30T15:23:00Z" }},
      GOOG: { latestTrade: trade, currency: "EUR" },
    }, now);
    expect(quote.AAPL.marketEvidence?.latestTrade?.size).toBeNull();
    expect(quote.AAPL.marketEvidence?.latestQuote).toMatchObject({spread:null,spreadPercent:null,bidSize:null});
    expect(quote.AAPL.marketEvidence?.minuteBar).toBeNull();
    expect(quote.AAPL.marketEvidence?.dailyBar).toMatchObject({volume:null,vwap:null,tradeCount:null});
    expect(quote.AAPL.marketEvidence?.previousDailyBar).toBeNull();
    expect(quote.MSFT).toBeUndefined();
    expect(quote.GOOG).toBeUndefined();
    expect(normalizeAlpacaSnapshots({AAPL:{latestTrade:trade, latestQuote:{t:"2026-11-30T15:23:00Z",bp:209,ap:211}}},now).AAPL.marketEvidence?.latestQuote).toBeNull();
  });
  it("does not mark a latest observation current on a holiday, outside the observation session, or after its freshness window", () => {
    const holiday = normalizeAlpacaSnapshots({AAPL: {latestTrade:{...trade,t:"2026-11-26T15:00:00Z"}}}, new Date("2026-11-26T15:01:00Z")).AAPL.marketEvidence!;
    expect(holiday.latestTrade).toMatchObject({session:"outside",status:"stale"});
    const afterOpen = normalizeAlpacaSnapshots({AAPL: {latestTrade:{...trade,t:"2026-11-30T14:29:45Z"}}}, new Date("2026-11-30T14:31:00Z")).AAPL.marketEvidence!;
    expect(afterOpen.latestTrade).toMatchObject({session:"pre-market",status:"stale"});
    expect(normalizeAlpacaSnapshots({AAPL: {latestTrade:trade}}, new Date("2026-11-30T15:38:00Z")).AAPL.marketEvidence?.latestTrade?.status).toBe("stale");
  });
});

it("requests only the existing IEX snapshot, pins USD and excludes unexpected stock identities", async () => {
  vi.stubEnv("ALPACA_API_KEY", "example-key");
  vi.stubEnv("ALPACA_API_SECRET", "example-secret");
  const trade = { p: 19, t: "2026-11-30T15:59:00Z" }, prevDailyBar = { t: "2026-11-27T05:00:00Z", o: 18, h: 19, l: 18, c: 18.5, v: 100 };
  const fetcher = vi.fn(async (input: URL, init: RequestInit) => {
    expect(init.redirect).toBe("manual");
    expect(input.origin + input.pathname).toBe("https://data.alpaca.markets/v2/stocks/snapshots");
    // MSFT's IEX entry claims another identity, so MSFT alone is asked of the delayed consolidated feed.
    expect([{ symbols: "AAPL,MSFT", feed: "iex", currency: "USD" }, { symbols: "MSFT", feed: "delayed_sip", currency: "USD" }]).toContainEqual(Object.fromEntries(input.searchParams));
    return new Response(JSON.stringify({
      AAPL: { latestTrade: trade, prevDailyBar }, MSFT: { latestTrade: trade, symbol: "EXEL" }, EXEL: { latestTrade: trade },
    }), { headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetcher);
  vi.setSystemTime(new Date("2026-11-30T16:00:00Z"));
  try {
    const quotes = await getAlpacaSnapshots(["AAPL", "MSFT"]);
    expect(Object.keys(quotes)).toEqual(["AAPL"]);
    expect(quotes.AAPL.marketEvidence?.feed).toBe("IEX");
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(getAlpacaSnapshots(["AAPL,MSFT"])).rejects.toThrow("Invalid");
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
});

it("rejects upstream snapshot redirects without forwarding the credentials",async()=>{
  vi.stubEnv("ALPACA_API_KEY","test-key");vi.stubEnv("ALPACA_API_SECRET","test-secret");
  const fetcher=vi.fn(async()=>new Response(null,{status:307,headers:{location:"https://other.test/"}}));
  vi.stubGlobal("fetch",fetcher);
  try{
    await expect(getAlpacaSnapshots(["NVDA"])).rejects.toThrow("Upstream redirects are not accepted.");
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(expect.any(URL),expect.objectContaining({redirect:"manual"}));
  }finally{vi.unstubAllEnvs();vi.unstubAllGlobals();}
});


describe("extended and overnight stock snapshots",()=>{
 it("uses delayed consolidated SIP trades during pre-market and after-hours",()=>{
  const now=new Date("2026-11-30T21:30:00Z");
  const quote=normalizeAlpacaSnapshots({NVDA:{
   latestTrade:{p:152,s:100,t:"2026-11-30T21:15:00Z"},
   latestQuote:{t:"2026-11-30T21:14:00Z",bp:151.9,ap:152.1,bs:10,as:12},
   dailyBar:{t:"2026-11-30T05:00:00Z",o:150,h:153,l:149,c:152,v:100000},
   prevDailyBar:{t:"2026-11-27T05:00:00Z",o:148,h:151,l:147,c:150,v:90000}
  }},now,"delayed_sip").NVDA;
  expect(quote).toMatchObject({price:152,priceKind:"last-trade",previousClose:150});
  expect(quote.marketEvidence).toMatchObject({source:"Alpaca consolidated delayed SIP snapshot",feed:"delayed_sip"});
  expect(quote.marketEvidence?.latestTrade).toMatchObject({session:"after-hours",status:"current"});
 });
 it("uses the real-time overnight indicative midpoint and labels delayed trade prints",()=>{
  const now=new Date("2026-12-07T01:30:00Z");
  const quote=normalizeAlpacaSnapshots({NVDA:{
   latestTrade:{p:100,s:20,t:"2026-12-07T01:10:00Z"},
   latestQuote:{t:"2026-12-07T01:29:00Z",bp:99.9,ap:100.1,bs:3,as:4},
   prevDailyBar:{t:"2026-12-04T05:00:00Z",o:90,h:91,l:89,c:90,v:1000}
  }},now,"overnight").NVDA;
  expect(quote).toMatchObject({price:100,asOf:"2026-12-07T01:29:00Z",priceKind:"indicative-midpoint",previousClose:null,changePercent:null});
  expect(quote.marketEvidence).toMatchObject({source:"Alpaca overnight indicative snapshot",feed:"overnight"});
  expect(quote.marketEvidence?.latestTrade).toMatchObject({session:"overnight",status:"current"});
  expect(quote.marketEvidence?.latestQuote).toMatchObject({session:"overnight",status:"current"});
 });
 it("retains a last known weekend price but marks the observation stale",()=>{
  const quote=normalizeAlpacaSnapshots({NVDA:{
   latestTrade:{p:150.7,s:10,t:"2026-12-04T20:59:00Z"},
   latestQuote:{t:"2026-12-04T20:59:00Z",bp:150.6,ap:150.8}
  }},new Date("2026-12-05T15:00:00Z"),"delayed_sip").NVDA;
  expect(quote.price).toBe(150.7);
  expect(quote.marketEvidence?.latestTrade).toMatchObject({session:"regular",status:"stale"});
 });
 it("requests the overnight feed first when the overnight session is active",async()=>{
  vi.stubEnv("ALPACA_API_KEY","overnight-key");vi.stubEnv("ALPACA_API_SECRET","overnight-secret");
  vi.stubGlobal("fetch",vi.fn(async(input:URL)=>{
   expect(input.searchParams.get("feed")).toBe("overnight");
   expect(input.searchParams.get("symbols")).toBe("NVDA");
   return Response.json({NVDA:{latestTrade:{p:100,s:10,t:"2026-12-07T01:10:00Z"},latestQuote:{t:"2026-12-07T01:29:00Z",bp:99.9,ap:100.1}}});
  }));
  vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-07T01:30:00Z"));
  try{
   const quotes=await getAlpacaSnapshots(["NVDA"]);
   expect(quotes.NVDA.price).toBe(100);
   expect(quotes.NVDA.marketEvidence?.feed).toBe("overnight");
   expect(fetch).toHaveBeenCalledOnce();
  }finally{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();}
 });
});

it("drops an overnight print from an earlier night so the delayed consolidated price is used instead",async()=>{
 expect(normalizeAlpacaSnapshots({BBIO:{latestTrade:{p:68.23,s:5,t:"2026-10-23T03:42:00Z"}}},new Date("2026-12-17T06:30:00Z"),"overnight")).toEqual({});
 vi.stubEnv("ALPACA_API_KEY","overnight-key");vi.stubEnv("ALPACA_API_SECRET","overnight-secret");
 const feeds:string[]=[];
 vi.stubGlobal("fetch",vi.fn(async(input:URL)=>{
  const feed=input.searchParams.get("feed")!;feeds.push(feed);
  return Response.json(feed==="overnight"
   ?{BBIO:{latestTrade:{p:68.23,s:5,t:"2026-10-23T03:42:00Z"}}}
   :{BBIO:{latestTrade:{p:91.24,s:100,t:"2026-12-16T21:00:00Z"},prevDailyBar:{t:"2026-12-15T05:00:00Z",o:90,h:92,l:89,c:91.07,v:1000}}});
 }));
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-17T06:30:00Z"));
 try{
  const quotes=await getAlpacaSnapshots(["BBIO"]);
  expect(quotes.BBIO).toMatchObject({price:91.24,feed:"delayed_sip"});
  expect(feeds).toEqual(["overnight","delayed_sip"]);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();}
});

it("keeps an overnight indicative quote when the delayed trade print is absent",()=>{
 const quote=normalizeAlpacaSnapshots({NVDA:{
  latestQuote:{t:"2026-12-07T01:29:00Z",bp:99.9,ap:100.1,bs:3,as:4}
 }},new Date("2026-12-07T01:30:00Z"),"overnight").NVDA;
 expect(quote).toMatchObject({price:100,priceKind:"indicative-midpoint",asOf:"2026-12-07T01:29:00Z"});
 expect(quote.marketEvidence?.latestTrade).toBeNull();
 expect(quote.marketEvidence?.latestQuote).toMatchObject({session:"overnight",status:"current"});
});

it("calculates overnight indicative movement against the last regular-session close",()=>{
 const quote=normalizeAlpacaSnapshots({NVDA:{
  dailyBar:{t:"2026-12-07T05:00:00Z",o:88,h:92,l:87,c:90,v:100000},
  latestQuote:{t:"2026-12-08T01:29:00Z",bp:99.9,ap:100.1,bs:3,as:4}
 }},new Date("2026-12-08T01:30:00Z"),"overnight").NVDA;
 expect(quote).toMatchObject({price:100,previousClose:90,priceKind:"indicative-midpoint"});
 expect(quote.changePercent).toBeCloseTo(11.111111,5);
 expect(quote.previousCloseAsOf).toBe("2026-12-07T05:00:00Z");
});

// Mon 21 Dec 2026 during regular hours: YANT and RGR had no IEX trade yet, so IEX gave Friday's last trade
// (YANT measured against a 9 Dec close). Only those two get the delayed consolidated price.
it("gives the delayed consolidated price only to stocks with no IEX trade this session",async()=>{
 vi.stubEnv("ALPACA_API_KEY","k");vi.stubEnv("ALPACA_API_SECRET","s");
 const calls:{feed:string;symbols:string}[]=[];
 const fri={t:"2026-12-18T05:00:00Z",o:1,h:1,l:1,v:1000};
 vi.stubGlobal("fetch",vi.fn(async(input:URL)=>{
  const feed=input.searchParams.get("feed")!;calls.push({feed,symbols:input.searchParams.get("symbols")!});
  return Response.json(feed==="iex"?{
   MSFT:{latestTrade:{p:463.18,s:10,t:"2026-12-21T15:20:00Z"},prevDailyBar:{...fri,c:452.365}},
   YANT:{latestTrade:{p:77.22,s:100,t:"2026-12-18T19:40:47Z"},prevDailyBar:{t:"2026-12-09T05:00:00Z",o:1,h:1,l:1,v:10,c:66.09}},
   RGR:{latestTrade:{p:54.15,s:110,t:"2026-12-18T20:59:39Z"},prevDailyBar:{t:"2026-12-17T05:00:00Z",o:1,h:1,l:1,v:10,c:53.25}},
  }:{
   YANT:{latestTrade:{p:75.89,s:100,t:"2026-12-21T15:06:00Z"},latestQuote:{t:"2026-12-21T15:07:00Z",bp:75.8,ap:76},prevDailyBar:{...fri,c:81.43}},
   RGR:{latestTrade:{p:54.02,s:100,t:"2026-12-18T20:59:59Z"},prevDailyBar:{t:"2026-12-17T05:00:00Z",o:1,h:1,l:1,v:10,c:52.75}},
  });
 }));
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-21T15:22:00Z"));
 try{
  const quotes=await getAlpacaSnapshots(["MSFT","YANT","RGR"]);
  expect(calls).toEqual([{feed:"iex",symbols:"MSFT,YANT,RGR"},{feed:"delayed_sip",symbols:"YANT,RGR"}]);
  expect(quotes.MSFT).toMatchObject({feed:"iex",price:463.18});
  expect(quotes.YANT).toMatchObject({feed:"delayed_sip",price:75.89,priceKind:"last-trade",previousClose:81.43,previousCloseAsOf:"2026-12-18T05:00:00Z"});
  expect(quotes.YANT.changePercent).toBeCloseTo(-6.80,2);
  // No consolidated trade today either: keep IEX's reading, which the watchlist then leaves out.
  expect(quotes.RGR).toMatchObject({feed:"iex",price:54.15});
 }finally{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();}
});

it("skips the delayed request when every stock traded on IEX this session",async()=>{
 vi.stubEnv("ALPACA_API_KEY","k");vi.stubEnv("ALPACA_API_SECRET","s");
 vi.stubGlobal("fetch",vi.fn(async()=>Response.json({MSFT:{latestTrade:{p:463.18,s:10,t:"2026-12-21T15:20:00Z"},prevDailyBar:{t:"2026-12-18T05:00:00Z",o:1,h:1,l:1,v:1,c:452.365}}})));
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-21T15:22:00Z"));
 try{
  await getAlpacaSnapshots(["MSFT"]);
  expect(fetch).toHaveBeenCalledOnce();
 }finally{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();}
});

const liveMsft={MSFT:{latestTrade:{p:463.18,s:10,t:"2026-12-21T15:20:00Z"},prevDailyBar:{t:"2026-12-18T05:00:00Z",o:1,h:1,l:1,v:1,c:452.365}}};
it("asks the live feed once more before using delayed prices for every stock",async()=>{
 vi.stubEnv("ALPACA_API_KEY","k");vi.stubEnv("ALPACA_API_SECRET","s");
 const feeds:string[]=[];
 vi.stubGlobal("fetch",vi.fn(async(input:URL)=>{const feed=input.searchParams.get("feed")!;feeds.push(feed);
  return feeds.length===1?new Response("busy",{status:500}):Response.json(liveMsft);}));
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-21T15:22:00Z"));
 try{
  const reading=await readAlpacaSnapshots(["MSFT"]);
  expect(feeds).toEqual(["iex","iex"]);
  expect(reading).toMatchObject({liveFeedFailed:false,quotes:{MSFT:{feed:"iex",price:463.18}}});
 }finally{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();}
});

it("says the live feed failed when both tries fail, and labels the delayed prices it used",async()=>{
 vi.stubEnv("ALPACA_API_KEY","k");vi.stubEnv("ALPACA_API_SECRET","s");
 const feeds:string[]=[];
 vi.stubGlobal("fetch",vi.fn(async(input:URL)=>{const feed=input.searchParams.get("feed")!;feeds.push(feed);
  return feed==="iex"?new Response("busy",{status:500}):Response.json({MSFT:{latestTrade:{p:462.9,s:10,t:"2026-12-21T15:06:00Z"},prevDailyBar:{t:"2026-12-18T05:00:00Z",o:1,h:1,l:1,v:1,c:452.15}}});}));
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-21T15:22:00Z"));
 try{
  const reading=await readAlpacaSnapshots(["MSFT"]);
  expect(feeds).toEqual(["iex","iex","delayed_sip"]);
  expect(reading.liveFeedFailed).toBe(true);
  expect(reading.quotes.MSFT).toMatchObject({feed:"delayed_sip",price:462.9,previousClose:452.15});
 }finally{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();}
});

it("keeps a single live request outside regular hours",async()=>{
 vi.stubEnv("ALPACA_API_KEY","k");vi.stubEnv("ALPACA_API_SECRET","s");
 const feeds:string[]=[];
 vi.stubGlobal("fetch",vi.fn(async(input:URL)=>{feeds.push(input.searchParams.get("feed")!);return new Response("busy",{status:500});}));
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-21T22:00:00Z"));
 try{
  await expect(readAlpacaSnapshots(["MSFT"])).rejects.toThrow("500");
  expect(feeds).toEqual(["delayed_sip","iex"]);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();}
});

it("reuses completed overlapping snapshots without refreshing their provider retrieval time, and isolates feeds and credentials",async()=>{
 vi.stubEnv("ALPACA_API_KEY","overlap-key");vi.stubEnv("ALPACA_API_SECRET","overlap-secret");
 const calls:string[]=[];
 vi.stubGlobal("fetch",vi.fn(async(input:URL)=>{
  const symbols=input.searchParams.get("symbols")!;calls.push(input.searchParams.get("feed")+":"+symbols);
  return Response.json(Object.fromEntries(symbols.split(",").map(s=>[s,liveMsft.MSFT])));
 }));
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-21T15:22:00Z"));
 try{
  const first=await getAlpacaSnapshots(["MSFT"]);
  vi.advanceTimersByTime(1000);
  const second=await getAlpacaSnapshots(["MSFT","NVDA"]);
  expect(calls).toEqual(["iex:MSFT","iex:NVDA"]);
  expect(second.MSFT).toEqual(first.MSFT);
  expect(second.NVDA.marketEvidence?.retrievedAt).toBe("2026-12-21T15:22:01.000Z");
  await getAlpacaSnapshots(["MSFT"],"delayed_sip");
  expect(calls.at(-1)).toBe("delayed_sip:MSFT");
  vi.advanceTimersByTime(1000);
  await getAlpacaSnapshots(["MSFT"]);
  expect(calls.at(-1)).toBe("iex:MSFT");
  vi.stubEnv("ALPACA_API_SECRET","rotated");
  const count=calls.length;
  await getAlpacaSnapshots(["MSFT"]);
  expect(calls).toHaveLength(count+1);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();}
});

it("does not retry or fan out a 429 to delayed SIP, but resumes after reset",async()=>{
 vi.stubEnv("ALPACA_API_KEY","limit-key");vi.stubEnv("ALPACA_API_SECRET","limit-secret");
 const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
 const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null,{status:429,headers:{"retry-after":"5"}})).mockImplementation(async()=>Response.json(liveMsft));
 vi.stubGlobal("fetch",fetcher);vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-21T15:22:00Z"));
 try{
  await expect(readAlpacaSnapshots(["MSFT"])).rejects.toThrow("(429)");
  await expect(readAlpacaSnapshots(["MSFT"])).rejects.toThrow("(429)");
  expect(fetcher).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(5000);
  expect((await readAlpacaSnapshots(["MSFT"])).quotes.MSFT.price).toBe(463.18);
  expect(fetcher).toHaveBeenCalledTimes(2);
 }finally{warn.mockRestore();vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();}
});


it("forces a provider read for the health probe and invalidates cached snapshots at the session boundary",async()=>{
 vi.stubEnv("ALPACA_API_KEY","probe-key");vi.stubEnv("ALPACA_API_SECRET","probe-secret");
 const fetcher=vi.fn(async()=>Response.json(liveMsft));vi.stubGlobal("fetch",fetcher);
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-21T20:59:59Z"));
 try{
  await getAlpacaSnapshots(["MSFT"],"iex");
  await getAlpacaSnapshots(["MSFT"],"iex");
  expect(fetcher).toHaveBeenCalledTimes(1);
  await getAlpacaSnapshots(["MSFT"],"iex",{forceProvider:true});
  expect(fetcher).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(1000);
  await getAlpacaSnapshots(["MSFT"],"iex");
  expect(fetcher).toHaveBeenCalledTimes(3);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();}
});

describe("IEX quotes far from trading", () => {
  const quote = (bid: number, ask: number) => ({ asOf: "2026-12-22T15:50:00Z", session: "regular" as const, status: "current" as const, bid, ask, bidSize: 100, askSize: 100,
    sizeUnit: "shares" as const, spread: ask - bid, spreadPercent: (ask - bid) / ((ask + bid) / 2) * 100 });
  const minute = (low: number, high: number) => ({ asOf: "2026-12-22T15:49:00Z", session: "regular" as const, status: "current" as const, open: low, high, low, close: high, volume: 100, vwap: null, tradeCount: 1 });
  it("drops a one-exchange book that is far wider than trading", () => {
    expect(iexQuoteFarFromTrading(quote(290, 322.21), 306.94, minute(306.8, 306.95))).toBe(true); // JPM, 10.5%
    expect(iexQuoteFarFromTrading(quote(245.01, 252), 244.98, minute(244.8, 245.2))).toBe(true); // trade below the bid
    expect(iexQuoteFarFromTrading(quote(226.63, 237.29), 226.8, null)).toBe(true); // nothing to compare with
  });
  it("keeps normal and genuinely wide quotes", () => {
    expect(iexQuoteFarFromTrading(quote(136.2, 136.22), 136.21, minute(136.07, 136.19))).toBe(false);
    expect(iexQuoteFarFromTrading(quote(135.7, 136.3), 136.2, minute(136.0, 136.2))).toBe(false); // 0.44%
    expect(iexQuoteFarFromTrading(quote(3.0, 3.06), 3.03, minute(2.98, 3.05))).toBe(false); // small cap, 2% but within its range
  });
});

