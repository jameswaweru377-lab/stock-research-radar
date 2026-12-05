import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
import {GET} from "./route";
const req=(query:string)=>new Request("https://example.test/api/market/stream-ticket?"+query,{headers:{cookie:"radar-access=owner"}});
beforeEach(()=>{privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"owner"});vi.stubEnv("ALPACA_API_SECRET","test-secret");});
afterEach(()=>vi.unstubAllEnvs());
describe("market stream ticket",()=>{
 it("issues a signed, pair-scoped crypto ticket for an authenticated owner",async()=>{
  const response=await GET(req("symbol=BTC%2FUSD"));
  expect(response.status).toBe(200);
  const {ticket}=await response.json();
  expect(JSON.parse(Buffer.from(ticket.split(".")[0],"base64url").toString())).toMatchObject({symbol:"BTC/USD"});
  expect(ticket).not.toContain("test-secret");
 });
 it("rejects arbitrary crypto pairs",async()=>{expect((await GET(req("symbol=BAD%2FUSD"))).status).toBe(400);});
});
