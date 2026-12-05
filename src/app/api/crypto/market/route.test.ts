import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor,readCryptoMarket,readCryptoQuotes}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn(),readCryptoMarket:vi.fn(),readCryptoQuotes:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
vi.mock("@/lib/market/crypto-market.server",()=>({readCryptoMarket,readCryptoQuotes}));
import {GET} from "./route";
const base="https://example.test/api/crypto/market";
const ownerCookie={cookie:"radar-access=owner-token"};
beforeEach(()=>{privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"owner"});readCryptoMarket.mockResolvedValue({status:"ok"});readCryptoQuotes.mockResolvedValue({status:"ok"});});
afterEach(()=>vi.resetAllMocks());
describe("crypto market privacy",()=>{
 it("blocks public mode, cross-origin and unauthenticated access before requesting provider data",async()=>{
  privateEnabled.mockReturnValue(false);
  expect((await GET(new Request(base,{headers:ownerCookie}))).status).toBe(403);
  privateEnabled.mockReturnValue(true);
  expect((await GET(new Request(base,{headers:{...ownerCookie,origin:"https://other.test"}}))).status).toBe(403);
  expect((await GET(new Request(base))).status).toBe(401);
  expect((await GET(new Request(base,{headers:{cookie:"radar-access=a; radar-access=b"}}))).status).toBe(401);
  ownerFor.mockResolvedValue(null);
  expect((await GET(new Request(base,{headers:ownerCookie}))).status).toBe(401);
  expect(readCryptoMarket).not.toHaveBeenCalled();
  expect(readCryptoQuotes).not.toHaveBeenCalled();
 });
 it("rejects arbitrary query input and grants only the verified owner read-only data",async()=>{
  expect((await GET(new Request(base+"?symbol=bad%2FUSD",{headers:ownerCookie}))).status).toBe(400);
  expect((await GET(new Request(base+"?interval=0s",{headers:ownerCookie}))).status).toBe(400);
  const response=await GET(new Request(base+"?symbol=ETH%2FUSD&interval=1s",{headers:ownerCookie}));
  expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toContain("no-store");
  expect(readCryptoMarket).toHaveBeenCalledExactlyOnceWith("ETH/USD","1s");
 });
 it("authorizes quote-only requests and rejects unknown views",async()=>{
  expect((await GET(new Request(base+"?view=quotes"))).status).toBe(401);
  expect((await GET(new Request(base+"?view=arbitrary",{headers:ownerCookie}))).status).toBe(400);
  expect((await GET(new Request(base+"?view=quotes",{headers:ownerCookie}))).status).toBe(200);
  expect(readCryptoQuotes).toHaveBeenCalledTimes(1);expect(readCryptoMarket).not.toHaveBeenCalled();
 });
 it("returns 429 if both sources fail due to provider quota",async()=>{
  readCryptoMarket.mockResolvedValue({status:"unavailable",rateLimited:true});
  expect((await GET(new Request(base,{headers:ownerCookie}))).status).toBe(429);
 });
});
