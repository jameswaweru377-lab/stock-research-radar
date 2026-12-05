import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
import {GET} from "./route";
const req=(query:string)=>new Request("https://example.test/api/market/stream-ticket?"+query,{headers:{cookie:"radar-access=owner"}});
beforeEach(()=>{
 privateEnabled.mockReturnValue(true);
 ownerFor.mockResolvedValue({id:"owner"});
 vi.stubEnv("ALPACA_API_SECRET","old-alpaca-secret");
 vi.stubEnv("MARKET_STREAM_SIGNING_SECRET","dedicated-stream-secret");
 vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({ok:true,symbol:"BTC/USD"})));
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("market stream ticket",()=>{
 it("issues a signed, pair-scoped ticket only after the Worker validates its signature",async()=>{
  const response=await GET(req("symbol=BTC%2FUSD"));
  expect(response.status).toBe(200);
  const body=await response.json();
  expect(JSON.parse(Buffer.from(body.ticket.split(".")[0],"base64url").toString())).toMatchObject({symbol:"BTC/USD"});
  expect(body.ticket).not.toContain("dedicated-stream-secret");
  const [payload,signature]=body.ticket.split(".");
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode("dedicated-stream-secret"),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  expect(await crypto.subtle.verify("HMAC",key,Buffer.from(signature,"base64url"),new TextEncoder().encode(payload))).toBe(true);
  const oldKey=await crypto.subtle.importKey("raw",new TextEncoder().encode("old-alpaca-secret"),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  expect(await crypto.subtle.verify("HMAC",oldKey,Buffer.from(signature,"base64url"),new TextEncoder().encode(payload))).toBe(false);
  expect(body.url).toBe("wss://radar-market-stream.jameswaweru377.workers.dev/connect");
  const [target,init]=vi.mocked(fetch).mock.calls[0];
  expect(String(target)).toBe("https://radar-market-stream.jameswaweru377.workers.dev/validate-ticket");
  expect(init?.method).toBe("POST");
  const sent=JSON.parse(String(init?.body));
  expect(JSON.parse(Buffer.from(sent.ticket.split(".")[0],"base64url").toString())).toMatchObject({symbol:"BTC/USD"});
 });
 it("rejects arbitrary crypto pairs before contacting the Worker",async()=>{
  expect((await GET(req("symbol=BAD%2FUSD"))).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
 });
 it("reports when the app and Worker signing secrets do not match",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({ok:false,reason:"Stream ticket is invalid or expired."},{status:401})));
  const response=await GET(req("symbol=BTC%2FUSD"));
  expect(response.status).toBe(503);
  expect((await response.json()).reason).toContain("MARKET_STREAM_SIGNING_SECRET values must match");
 });
 it("reports when the shared Worker cannot be reached",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockRejectedValue(new Error("network unavailable")));
  const response=await GET(req("symbol=BTC%2FUSD"));
  expect(response.status).toBe(503);
  expect((await response.json()).reason).toContain("Could not reach the shared market-stream Worker");
 });
});
