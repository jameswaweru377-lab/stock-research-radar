import {afterEach,describe,expect,it,vi} from "vitest";
import {readCryptoMarket,readCryptoQuotes} from "./crypto-market.server";
const now=Date.parse("2026-12-05T03:50:00Z");
const snap={snapshots:{"BTC/USD":{latestQuote:{bp:100,ap:102,t:"2026-12-05T03:49:49Z"}}}};
const bars={bars:{"BTC/USD":[{t:"2026-12-05T03:49:00Z",o:100,h:102,l:99,c:101,v:.1}]}};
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
 it("returns partial coverage and rate-limit notice without inventing missing chart data",async()=>{
  creds();
  const fetcher=vi.fn<typeof fetch>().mockImplementation(async input=>String(input).includes("/snapshots?")?Response.json(snap):new Response("",{status:429}));
  const r=await readCryptoMarket("BTC/USD","1s",fetcher,()=>now);
  expect(r).toMatchObject({status:"partial",rateLimited:true,chart:{bars:[],error:expect.stringContaining("rate limit")}});
  expect(new URL(String(fetcher.mock.calls[1][0])).pathname).toBe("/v1beta3/crypto/us/trades");
  expect(new URL(String(fetcher.mock.calls[1][0])).searchParams.get("limit")).toBe("2000");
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
