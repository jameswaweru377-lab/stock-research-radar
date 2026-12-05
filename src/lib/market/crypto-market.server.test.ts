import {afterEach,describe,expect,it,vi} from "vitest";
import {readCryptoMarket,readCryptoQuotes} from "./crypto-market.server";
const now=Date.parse("2026-12-05T03:50:00Z");
const snap={snapshots:{"BTC/USD":{latestQuote:{bp:100,ap:102,t:"2026-12-05T03:49:49Z"}}}};
const bars={bars:{"BTC/USD":[{t:"2026-12-05T03:49:00Z",o:100,h:102,l:99,c:101,v:.1}]}};
const historyQuotes={quotes:{"BTC/USD":[{t:"2026-12-05T03:49:40.100Z",bp:100,ap:102},{t:"2026-12-05T03:49:41.100Z",bp:101,ap:103}]}};
afterEach(()=>vi.unstubAllEnvs());
function creds(){vi.stubEnv("ALPACA_API_KEY","test-key");vi.stubEnv("ALPACA_API_SECRET","test-secret");}
describe("bounded crypto provider requests",()=>{
 it("fetches only the batched snapshots on the cryptocurrencies market tab",async()=>{
  creds();
  const fetcher=vi.fn<typeof fetch>().mockResolvedValue(Response.json(snap));
  const result=await readCryptoQuotes(fetcher,()=>now);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(new URL(String(fetcher.mock.calls[0][0])).pathname).toBe("/v1beta3/crypto/us/snapshots");
  expect(result).toMatchObject({status:"ok",chart:{bars:[],error:null},quotes:[{symbol:"BTC/USD"}]});
 });
 it("uses fixed US crypto endpoints, manual redirect rejection and read-only bounded calls",async()=>{
  creds();
  const fetcher=vi.fn<typeof fetch>().mockImplementation(async input=>Response.json(String(input).includes("/snapshots?")?snap:bars));
  const result=await readCryptoMarket("BTC/USD","1m",fetcher,()=>now);
  expect(result.status).toBe("ok");expect(result.chart.bars).toHaveLength(1);expect(fetcher).toHaveBeenCalledTimes(2);
  for(const [input,init] of fetcher.mock.calls){expect(new URL(String(input)).origin).toBe("https://data.alpaca.markets");expect(init?.redirect).toBe("manual");expect(init?.method).toBeUndefined();}
  expect(new URL(String(fetcher.mock.calls[0][0])).searchParams.get("symbols")).toBe("BTC/USD,ETH/USD,SOL/USD,AVAX/USD");
  expect(new URL(String(fetcher.mock.calls[1][0])).searchParams.get("limit")).toBe("125");
  expect(JSON.stringify(result)).not.toContain("test-secret");
 });
 it("loads historical quote updates for second candles alongside executed trades",async()=>{
  creds();
  const fetcher=vi.fn<typeof fetch>().mockImplementation(async input=>{
   const path=new URL(String(input)).pathname;
   return path.endsWith("/snapshots")?Response.json(snap):path.endsWith("/trades")?Response.json({trades:{"BTC/USD":[{t:"2026-12-05T03:49:40.200Z",p:101,s:.1}]}}):Response.json(historyQuotes);
  });
  const result=await readCryptoMarket("BTC/USD","5s",fetcher,()=>now);
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(result).toMatchObject({status:"ok",chart:{quotes:historyQuotes.quotes["BTC/USD"],error:null}});
  const quoteCall=fetcher.mock.calls.find(([input])=>new URL(String(input)).pathname.endsWith("/quotes"));
  expect(quoteCall).toBeDefined();
  expect(new URL(String(quoteCall![0])).searchParams.get("limit")).toBe("10000");
  const tradeCall=fetcher.mock.calls.find(([input])=>new URL(String(input)).pathname.endsWith("/trades"));
  expect(tradeCall).toBeDefined();
  expect(new URL(String(tradeCall![0])).searchParams.get("limit")).toBe("10000");
  expect(new URL(String(quoteCall![0])).searchParams.get("start")).toBe(new Date(now-330_000).toISOString());
  expect(result.chart.bounded).toBe(true);
 });
 it("paginates historical quote updates to cover the full 15-second chart window",async()=>{
  creds();
  const firstPage={quotes:{"BTC/USD":[
   {t:"2026-12-05T03:49:59.100Z",bp:100,ap:102},
   {t:"2026-12-05T03:49:58.100Z",bp:99,ap:101}
  ]},next_page_token:"older-page"};
  const secondPage={quotes:{"BTC/USD":[
   {t:"2026-12-05T03:35:01.100Z",bp:98,ap:100},
   {t:"2026-12-05T03:35:00.100Z",bp:97,ap:99}
  ]},next_page_token:null};
  const fetcher=vi.fn<typeof fetch>().mockImplementation(async input=>{
   const url=new URL(String(input)),path=url.pathname;
   if(path.endsWith("/snapshots"))return Response.json(snap);
   if(path.endsWith("/trades"))return Response.json({trades:{"BTC/USD":[{t:"2026-12-05T03:49:59.200Z",p:101,s:.1}]}});
   return Response.json(url.searchParams.get("page_token")==="older-page"?secondPage:firstPage);
  });
  const result=await readCryptoMarket("BTC/USD","15s",fetcher,()=>now);
  const quoteCalls=fetcher.mock.calls.filter(([input])=>new URL(String(input)).pathname.endsWith("/quotes"));
  expect(quoteCalls).toHaveLength(2);
  expect(new URL(String(quoteCalls[0][0])).searchParams.get("limit")).toBe("10000");
  expect(new URL(String(quoteCalls[1][0])).searchParams.get("page_token")).toBe("older-page");
  expect(result.chart.quotes).toHaveLength(4);
  expect(result.chart.bounded).toBe(false);
 });
 it("fetches only the incremental quote window after the cached minute boundary",async()=>{
  creds();
  const current=now+25_000;
  const recent={quotes:{"BTC/USD":[{t:"2026-12-05T03:50:10.100Z",bp:102,ap:104}]}};
  const fetcher=vi.fn<typeof fetch>().mockImplementation(async input=>{
   const url=new URL(String(input)),path=url.pathname;
   if(path.endsWith("/snapshots"))return Response.json(snap);
   if(path.endsWith("/trades"))return Response.json({trades:{"BTC/USD":[{t:"2026-12-05T03:50:10.200Z",p:103,s:.1}]}});
   return Response.json(url.searchParams.get("start")===new Date(now).toISOString()?recent:historyQuotes);
  });
  const result=await readCryptoMarket("BTC/USD","5s",fetcher,()=>current);
  const quoteCalls=fetcher.mock.calls.filter(([input])=>new URL(String(input)).pathname.endsWith("/quotes"));
  expect(quoteCalls).toHaveLength(2);
  expect(new URL(String(quoteCalls[0][0])).searchParams.get("end")).toBe(new Date(now).toISOString());
  expect(new URL(String(quoteCalls[1][0])).searchParams.get("start")).toBe(new Date(now).toISOString());
  expect(new URL(String(quoteCalls[1][0])).searchParams.get("end")).toBe(new Date(current).toISOString());
  expect(result.chart.quotes).toHaveLength(3);
 });
 it("falls back to genuine trade candles if historical quote data is unavailable",async()=>{
  creds();
  const fetcher=vi.fn<typeof fetch>().mockImplementation(async input=>{
   const path=new URL(String(input)).pathname;
   return path.endsWith("/snapshots")?Response.json(snap):path.endsWith("/trades")?Response.json({trades:{"BTC/USD":[{t:"2026-12-05T03:49:40.200Z",p:101,s:.1}]}}):new Response("",{status:403});
  });
  const result=await readCryptoMarket("BTC/USD","1s",fetcher,()=>now);
  expect(result.status).toBe("ok");
  expect(result.chart.error).toBeNull();
  expect(result.chart.trades).toHaveLength(1);
  expect(result.chart.quotes).toEqual([]);
 });
 it("returns partial coverage and rate-limit notice without inventing missing chart data",async()=>{
  creds();
  const fetcher=vi.fn<typeof fetch>().mockImplementation(async input=>{
   const path=new URL(String(input)).pathname;
   return path.endsWith("/snapshots")?Response.json(snap):new Response("",{status:429});
  });
  const r=await readCryptoMarket("BTC/USD","1s",fetcher,()=>now);
  expect(r).toMatchObject({status:"partial",rateLimited:true,chart:{bars:[],quotes:[],error:expect.stringContaining("rate limit")}});
  expect(new URL(String(fetcher.mock.calls[1][0])).pathname).toBe("/v1beta3/crypto/us/trades");
  expect(new URL(String(fetcher.mock.calls[1][0])).searchParams.get("limit")).toBe("10000");
  expect(new URL(String(fetcher.mock.calls[2][0])).pathname).toBe("/v1beta3/crypto/us/quotes");
  expect(new URL(String(fetcher.mock.calls[2][0])).searchParams.get("limit")).toBe("10000");
 });
 it("does not fetch without configured credentials or follow redirect locations",async()=>{
  vi.stubEnv("ALPACA_API_KEY","");vi.stubEnv("ALPACA_API_SECRET","");
  const fetcher=vi.fn<typeof fetch>().mockResolvedValue(new Response("",{status:302,headers:{Location:"https://malicious.test"}}));
  expect((await readCryptoMarket("BTC/USD","1m",fetcher,()=>now)).status).toBe("unavailable");expect(fetcher).not.toHaveBeenCalled();
  creds();
  expect((await readCryptoMarket("BTC/USD","1m",fetcher,()=>now)).status).toBe("unavailable");
  expect(fetcher).toHaveBeenCalledTimes(2);
 });
});
