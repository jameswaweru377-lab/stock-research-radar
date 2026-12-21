import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {GET} from "./route";

const mocks=vi.hoisted(()=>({owner:vi.fn(),universe:vi.fn(),quotes:vi.fn(),names:vi.fn(),cache:vi.fn()}));
vi.mock("@/lib/private-session",()=>({accessCookie:"token",privateEnabled:()=>true,ownerFor:mocks.owner}));
vi.mock("@/lib/market/listing-snapshot.server",()=>({readStrongMembership:mocks.universe,readListingSymbols:mocks.names}));
vi.mock("@/lib/market/alpaca",()=>({getAlpacaRegularSnapshotBatch:mocks.quotes}));
vi.mock("@/lib/market/chart-map-cache.server",()=>({cachedMapValue:mocks.cache}));
const request=(path="",cookie="token=verified")=>new Request("https://radar.test/api/market/strong-session-moves"+path,{headers:{cookie,"sec-fetch-site":"same-origin"}});
beforeEach(()=>{
 vi.resetAllMocks();vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-21T19:00:00Z"));
 mocks.owner.mockResolvedValue(true);
 mocks.cache.mockImplementation(async(_key,_ttl,load)=>load());
 mocks.universe.mockResolvedValue({session:"2026-12-18",symbols:Array.from({length:310},(_,i)=>"M"+String(i).padStart(3,"0"))});
 mocks.quotes.mockResolvedValue({M299:{symbol:"M299",previousClose:100,previousCloseAsOf:"2026-12-18T05:00:00Z",asOf:"2026-12-21T18:59:00Z",price:106,feed:"iex"}});
 mocks.names.mockResolvedValue({rows:[{symbol:"M299",name:"Current Winner"}]});
});
afterEach(()=>vi.useRealTimers());

it("rejects caller-selected symbols or missing authentication before reading the feed",async()=>{
 expect((await GET(request("?symbols=ABC"))).status).toBe(403);
 expect((await GET(request("","other=1"))).status).toBe(401);
 expect(mocks.universe).not.toHaveBeenCalled();
 expect(mocks.quotes).not.toHaveBeenCalled();
});

it("ranks a new winner from the bounded Strong membership, keeps its name, and admits incomplete coverage",async()=>{
 const response=await GET(request());
 expect(response.status).toBe(200);
 expect(response.headers.get("cache-control")).toContain("private, no-store");
 expect(mocks.cache).toHaveBeenCalledWith(["strong-session-moves-v1","2026-12-21"],60,expect.any(Function));
 expect(mocks.quotes).toHaveBeenCalledTimes(1);
 expect(mocks.quotes.mock.calls[0]?.[0]).toHaveLength(300);
 expect(mocks.quotes.mock.calls[0]?.[0]).not.toContain("M309");
 const {reading}=await response.json();
 expect(reading).toMatchObject({requested:300,total:310,covered:1,
   up:[{symbol:"M299",name:"Current Winner",feed:"iex"}],down:[]});
});

it("does not read membership or provider data outside the current regular session",async()=>{
 vi.setSystemTime(new Date("2026-12-21T21:15:00Z"));
 const result=await GET(request());
 expect(await result.json()).toEqual({status:"closed"});
 expect(mocks.universe).not.toHaveBeenCalled();
 expect(mocks.quotes).not.toHaveBeenCalled();
});
