import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor,fetchWithoutRedirect}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn(),fetchWithoutRedirect:vi.fn()}));
vi.mock("../../../../lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
vi.mock("../../../../lib/fetch-without-redirect",()=>({fetchWithoutRedirect}));
import {GET} from "./route";
const url="https://example.test/api/crypto/history";
const headers={cookie:"radar-access=owner-token"};
const bar=(minute:number)=>({t:new Date(Date.UTC(2026,0,1,0,minute)).toISOString(),o:100,h:102,l:99,c:101,v:1.5});
beforeEach(()=>{
 privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"owner"});
 vi.stubEnv("ALPACA_API_KEY","test-key");vi.stubEnv("ALPACA_API_SECRET","test-secret");
 fetchWithoutRedirect.mockImplementation(async(input:URL,init:RequestInit)=>{expect(init.redirect).toBe("manual");expect(input.origin+input.pathname).toBe("https://data.alpaca.markets/v1beta3/crypto/us/bars");return Response.json({bars:{"BTC/USD":[bar(1),bar(2)]}});});
});
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks();});
describe("crypto one-minute validation history",()=>{
 it("returns owner-only five-day one-minute bars",async()=>{
  const response=await GET(new Request(url+"?symbol=BTC%2FUSD",{headers}));
  expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toContain("no-store");
  const body=await response.json();
  expect(body).toMatchObject({status:"ok",symbol:"BTC/USD",timeframe:"1Min",source:"Alpaca US crypto",requestedDays:5});
  expect(body.history).toHaveLength(2);
  expect(fetchWithoutRedirect).toHaveBeenCalledTimes(1);
  const endpoint=fetchWithoutRedirect.mock.calls[0][0] as URL;
  expect(endpoint.searchParams.get("timeframe")).toBe("1Min");
  expect(endpoint.searchParams.get("limit")).toBe("10000");
  expect(endpoint.searchParams.get("end")).toBeTruthy();
 });
 it("rejects public, cross-origin and unauthenticated requests before fetching",async()=>{
  privateEnabled.mockReturnValue(false);
  expect((await GET(new Request(url,{headers}))).status).toBe(403);
  privateEnabled.mockReturnValue(true);
  expect((await GET(new Request(url,{headers:{...headers,origin:"https://attacker.test"}}))).status).toBe(403);
  expect((await GET(new Request(url))).status).toBe(401);
  expect(fetchWithoutRedirect).not.toHaveBeenCalled();
 });
 it("rejects unsupported pairs and fails closed on provider redirects",async()=>{
  expect((await GET(new Request(url+"?symbol=FAKE%2FUSD",{headers}))).status).toBe(400);
  fetchWithoutRedirect.mockRejectedValueOnce(new TypeError("Upstream redirects are not accepted."));
  const response=await GET(new Request(url,{headers}));
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({status:"unavailable",reason:"Upstream redirects are not accepted."});
 });
 it("returns a rate-limit response without exposing provider credentials",async()=>{
  fetchWithoutRedirect.mockResolvedValueOnce(new Response(null,{status:429}));
  const response=await GET(new Request(url,{headers}));
  expect(response.status).toBe(429);
  expect(await response.json()).toMatchObject({reason:"Alpaca rate limit reached. Try again later."});
 });
});
