import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
vi.mock("next/cache",()=>({unstable_cache:<T,>(read:T)=>read}));
let GET:typeof import("./route").GET;
const base="https://example.test/api/market/chart?symbol=NVDA&interval=1m";
const ownerCookie={cookie:"radar-access=owner-token"};
beforeEach(async()=>{vi.resetModules();GET=(await import("./route")).GET;vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-12-06T12:00:00Z"));privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"owner"});vi.stubEnv("ALPACA_API_KEY","test-key");vi.stubEnv("ALPACA_API_SECRET","test-secret");});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();vi.resetAllMocks();});
describe("stock chart provider security and Worker compatibility",()=>{
 it("loads real provider bars in manual redirect mode",async()=>{
  const fetcher=vi.fn(async (url:URL,init:RequestInit)=>{
   if(init.redirect!=="manual")throw new Error("Cloudflare rejects redirect error mode");
   expect(url.origin+url.pathname).toBe("https://data.alpaca.markets/v2/stocks/NVDA/bars");
   expect(url.searchParams.get("feed")).toBe("sip");
   return Response.json({bars:[{t:"2026-12-04T20:59:00Z",o:100,h:102,l:99,c:101,v:10}]});
  });
  vi.stubGlobal("fetch",fetcher);
  const response=await GET(new Request(base,{headers:ownerCookie}));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({status:"ok",source:"Alpaca consolidated SIP",feed:"sip",bars:[{close:101,volume:10}],latestBarAt:expect.any(String),retrievedAt:expect.any(String)});
 });
 it("rejects redirect replies without forwarding credentials",async()=>{
  const fetcher=vi.fn(async()=>new Response(null,{status:302,headers:{location:"https://other.test/"}}));
  vi.stubGlobal("fetch",fetcher);
  const response=await GET(new Request(base,{headers:ownerCookie}));
  expect(response.status).toBe(503);expect(await response.json()).toMatchObject({status:"unavailable",reason:"Market data is temporarily unavailable. Try again later.",code:"CHART_UNAVAILABLE"});
  expect(fetcher).toHaveBeenCalledTimes(1);expect(fetcher).toHaveBeenCalledWith(expect.any(URL),expect.objectContaining({redirect:"manual"}));
 });
 it("does not fetch data for unauthorized users",async()=>{
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  expect((await GET(new Request(base))).status).toBe(401);expect(fetcher).not.toHaveBeenCalled();
 });
});

it("combines delayed SIP extended hours and BOATS history with end times at least 15 minutes old in the overnight session",async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-07T01:30:00Z"));
 const fetcher=vi.fn(async(url:URL,init:RequestInit)=>{
  expect(init.redirect).toBe("manual");
  expect(Date.parse(url.searchParams.get("end")!)).toBeLessThanOrEqual(Date.now()-15*60_000);
  return Response.json({bars:url.searchParams.get("feed")==="sip"?[{t:"2026-12-05T00:30:00Z",o:100,h:102,l:99,c:100,v:10}]:[{t:"2026-12-07T01:00:00Z",o:100,h:102,l:99,c:101,v:10}]});
 });
 vi.stubGlobal("fetch",fetcher);
 try{
  const response=await GET(new Request(base,{headers:ownerCookie}));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({status:"ok",feed:"sip+boats",sessionState:"overnight",bars:[{close:100},{close:101}]});
   expect(fetcher.mock.calls.map(([url])=>url.searchParams.get("feed"))).toEqual(["sip","boats"]);
 }finally{vi.useRealTimers();}
});

it.each([
 [{cookie:"radar-access=owner-token; radar-access=second-token"},401],
 [{...ownerCookie,"sec-fetch-site":"cross-site"},403],
 [{...ownerCookie,origin:"https://other.test"},403],
] as const)("rejects ambiguous or cross-origin chart access before auth or provider I/O",async(headers,status)=>{
 const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
 expect((await GET(new Request(base,{headers}))).status).toBe(status);
 expect(ownerFor).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
});


it("reuses completed normal candles for the intended two-second window without renewing timestamps",async()=>{
 const fetcher=vi.fn(async()=>Response.json({bars:[{t:"2026-12-21T15:00:00Z",o:100,h:102,l:99,c:101,v:10}]}));
 vi.setSystemTime(new Date("2026-12-21T16:00:00Z"));
 vi.stubGlobal("fetch",fetcher);
 const request=()=>new Request(base,{headers:ownerCookie});
 const first=await (await GET(request())).json();
 expect(first.status).toBe("ok");
 expect(fetcher).toHaveBeenCalledTimes(2);
 vi.setSystemTime(new Date("2026-12-21T16:00:01Z"));
 expect(await (await GET(request())).json()).toEqual(first);
 expect(fetcher).toHaveBeenCalledTimes(2);
 vi.setSystemTime(new Date("2026-12-21T16:00:02Z"));
 expect((await (await GET(request())).json()).retrievedAt).not.toBe(first.retrievedAt);
 // The stable SIP history remains cached; only the live IEX leg is refreshed.
 expect(fetcher).toHaveBeenCalledTimes(3);
});
it("does not try alternate feeds after a 429 on the trade chart",async()=>{
 const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
 const fetcher=vi.fn(async()=>new Response(null,{status:429,headers:{"retry-after":"5"}}));
 vi.setSystemTime(new Date("2026-12-21T16:00:00Z"));vi.stubGlobal("fetch",fetcher);
 try{
  expect((await GET(new Request(base.replace("1m","10s"),{headers:ownerCookie}))).status).toBe(503);
  expect(fetcher).toHaveBeenCalledOnce();
 }finally{warn.mockRestore();}
});
