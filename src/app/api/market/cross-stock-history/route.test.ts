import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
import {POST} from "./route";
const url="https://example.test/api/market/cross-stock-history";
const headers={cookie:"radar-access=owner-token","content-type":"application/json"};
const bar=(day:number)=>({t:new Date(Date.UTC(2025,0,day,21)).toISOString(),o:100,h:102,l:99,c:101,v:1000});
beforeEach(()=>{privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"owner"});vi.stubEnv("ALPACA_API_KEY","test-key");vi.stubEnv("ALPACA_API_SECRET","test-secret");});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.resetAllMocks();});
describe("cross-stock history endpoint",()=>{
 it("loads multi-symbol split-adjusted daily IEX bars for an authorized owner",async()=>{
  const fetcher=vi.fn(async(input:URL,init:RequestInit)=>{
   expect(init.redirect).toBe("manual");
   expect(input.origin+input.pathname).toBe("https://data.alpaca.markets/v2/stocks/bars");
   expect(input.searchParams.get("symbols")).toBe("AAA,BBB,CCC,SPY");
   expect(input.searchParams.get("timeframe")).toBe("1Day");
   expect(input.searchParams.get("feed")).toBe("iex");
   expect(input.searchParams.get("adjustment")).toBe("split");
   return Response.json({bars:{AAA:[bar(1),bar(2)],BBB:[bar(1)],CCC:[bar(1)],SPY:[bar(1)]}});
  });
  vi.stubGlobal("fetch",fetcher);
  const response=await POST(new Request(url,{method:"POST",headers,body:JSON.stringify({symbols:["aaa","bbb","ccc"]})}));
  expect(response.status).toBe(200);
  const data=await response.json();
  expect(data).toMatchObject({status:"ok",source:"Alpaca IEX",timeframe:"1Day",symbols:["AAA","BBB","CCC"],barsBySymbol:{AAA:[{close:101},{close:101}]},marketProxy:[{close:101}]});
  expect(Object.keys(data.barsBySymbol)).toEqual(["AAA","BBB","CCC"]);
 });
 it("fetches ten years only when asked, and five by default",async()=>{
  const starts:number[]=[];
  vi.stubGlobal("fetch",vi.fn(async(input:URL)=>{starts.push(new Date(input.searchParams.get("start")!).getUTCFullYear());return Response.json({bars:{AAA:[bar(1)],BBB:[bar(1)],SPY:[bar(1)]}});}));
  const post=(extra:object)=>POST(new Request(url,{method:"POST",headers,body:JSON.stringify({symbols:["AAA","BBB"],...extra})}));
  const ten=await (await post({years:10})).json(),five=await (await post({years:7})).json();
  expect(ten.historyYears).toBe(10);expect(five.historyYears).toBe(5);
  expect(starts[0]).toBe(new Date().getUTCFullYear()-10);expect(starts[1]).toBe(new Date().getUTCFullYear()-5);
 });
 it("rejects unauthenticated requests without contacting Alpaca",async()=>{
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  const response=await POST(new Request(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({symbols:["AAA","BBB","CCC"]})}));
  expect(response.status).toBe(401);expect(fetcher).not.toHaveBeenCalled();
 });
 it("rejects an oversized ticker universe before contacting Alpaca",async()=>{
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  const symbols=Array.from({length:26},(_,i)=>"T"+i);
  const response=await POST(new Request(url,{method:"POST",headers,body:JSON.stringify({symbols})}));
  expect(response.status).toBe(400);expect(fetcher).not.toHaveBeenCalled();
 });
 it("fails closed on upstream redirects",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(null,{status:302,headers:{location:"https://attacker.test"}})));
  const response=await POST(new Request(url,{method:"POST",headers,body:JSON.stringify({symbols:["AAA","BBB","CCC"]})}));
  expect(response.status).toBe(503);expect(await response.json()).toMatchObject({status:"unavailable",reason:"Market data is temporarily unavailable. Try again later.",code:"CROSS_STOCK_HISTORY_UNAVAILABLE"});
 });
});
it("refuses a truncated provider result without fetching more pages",async()=>{
 const fetcher=vi.fn(async()=>Response.json({bars:{AAA:[bar(1)]},next_page_token:"more"}));
 vi.stubGlobal("fetch",fetcher);
 const response=await POST(new Request(url,{method:"POST",headers,body:JSON.stringify({symbols:["AAA","BBB","CCC"]})}));
 expect((await response.json()).status).toBe("unavailable");
 expect(fetcher).toHaveBeenCalledTimes(4);
});
