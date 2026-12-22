import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({enabled:vi.fn(),owner:vi.fn(),listing:vi.fn(),alpaca:vi.fn()}));
vi.mock("@/lib/private-session",()=>({accessCookie:"test-owner",privateEnabled:mocks.enabled,ownerFor:mocks.owner}));
vi.mock("@/lib/market/listing-snapshot.server",()=>({readListingSymbols:mocks.listing}));
vi.mock("@/lib/market/alpaca",()=>({getAlpacaSnapshots:mocks.alpaca}));
import {POST} from "./route";

const site="https://radar.example";
const now=Date.parse("2026-12-21T14:46:00Z");
function request(payload:object,origin=site,cookie="test-owner=fixture") {
  return new Request(site+"/api/market/portfolio-delayed",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json",Cookie:cookie},body:JSON.stringify(payload)});
}
beforeEach(()=>{
  vi.clearAllMocks();
  vi.setSystemTime(now);
  mocks.enabled.mockReturnValue(true);
  mocks.owner.mockResolvedValue({id:"fictional"});
  mocks.listing.mockResolvedValue({session:"2026-12-18",rows:[{symbol:"FICT",session:{date:"2026-12-18",close:10,change:-1.25}}]});
  mocks.alpaca.mockResolvedValue({FICT:{feed:"delayed_sip",asOf:"2026-12-21T14:30:00Z",previousClose:10,previousCloseAsOf:"2026-12-18T05:00:00Z",marketEvidence:{feed:"delayed_sip",latestTrade:{price:12,asOf:"2026-12-21T14:30:00Z",session:"regular"}}}});
});
afterEach(()=>vi.useRealTimers());

describe("private delayed portfolio quotes",()=>{
  it("only sends verified exact symbols, specifies the feed, and reuses the request for a minute",async()=>{
    const res=await POST(request({symbols:["FICT","UNKNOWN"]}));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect((await res.json()).marks).toEqual({FICT:{price:12,asOf:"2026-12-21T14:30:00Z",dayChangeBps:2000,previousClose:10}});
    expect(mocks.alpaca).toHaveBeenCalledExactlyOnceWith(["FICT"],"delayed_sip");
    await POST(request({symbols:["UNKNOWN","FICT"]}));
    expect(mocks.alpaca).toHaveBeenCalledTimes(1);
  });
  it("does not attach a comparison close from the wrong session",async()=>{
    vi.setSystemTime(now+10);
    mocks.listing.mockResolvedValueOnce({session:"2026-12-18",rows:[{symbol:"ZZZA"}]});
    mocks.alpaca.mockResolvedValueOnce({ZZZA:{feed:"delayed_sip",asOf:"2026-12-21T14:30:00Z",previousClose:10,previousCloseAsOf:"2026-12-17T05:00:00Z",marketEvidence:{feed:"delayed_sip",latestTrade:{price:12,asOf:"2026-12-21T14:30:00Z",session:"regular"}}}});
    const res=await POST(request({symbols:["ZZZA"]}));
    expect((await res.json()).marks).toEqual({ZZZA:{price:12,asOf:"2026-12-21T14:30:00Z"}});
  });
  it("does not perform price requests for off-origin, unsigned, or non-ticker-only payloads",async()=>{
    expect((await POST(request({symbols:["FICT"]},"https://not-radar.example"))).status).toBe(403);
    expect((await POST(request({symbols:["FICT"]},site,""))).status).toBe(401);
    expect((await POST(request({symbols:["FICT"],shares:3}))).status).toBe(400);
    expect((await POST(request({symbols:["FICT (unverified)"]}))).status).toBe(400);
    expect(mocks.listing).not.toHaveBeenCalled();
    expect(mocks.alpaca).not.toHaveBeenCalled();
  });
  it("withholds stale data and uses the saved split-adjusted close before delayed trading starts",async()=>{
    vi.setSystemTime(now+portfolioMinute());
    mocks.listing.mockResolvedValueOnce({session:"2026-12-01",rows:[{symbol:"FICT",session:{date:"2026-12-18",close:10,change:-1.25}}]});
    expect((await POST(request({symbols:["FICT"]}))).status).toBe(503);
    vi.setSystemTime(Date.parse("2026-12-21T14:30:00Z"));
    expect(await (await POST(request({symbols:["FICT"]}))).json()).toMatchObject({
      status:"ok",marks:{},completed:{session:"2026-12-18",changes:{FICT:-125},adjustmentMethod:"split"},
    });
    expect(mocks.alpaca).not.toHaveBeenCalled();
  });
  it("never uses an incorrectly dated or missing completed price in a holding tile",async()=>{
    vi.setSystemTime(Date.parse("2026-12-20T22:30:00Z"));
    mocks.listing.mockResolvedValueOnce({session:"2026-12-18",rows:[
      {symbol:"FICT",session:{date:"2026-12-17",close:10,change:9}},
      {symbol:"MISSING",session:{date:"2026-12-18",close:10,change:null}},
      {symbol:"OTHER",session:{date:"2026-12-18",close:10,change:0}},
    ]});
    const response=await POST(request({symbols:["FICT","MISSING","OTHER"]}));
    const body=await response.json();
    expect(body).toMatchObject({marks:{},completed:{session:"2026-12-18",changes:{OTHER:0},closes:{MISSING:{close:10},OTHER:{close:10,previousClose:10}}}});
    expect(body.completed.closes.FICT).toBeUndefined();
    expect(body.completed.closes.MISSING.previousClose).toBeUndefined();
    expect(mocks.alpaca).not.toHaveBeenCalled();
  });
});
function portfolioMinute(){return 60_000;}

it("returns business groups from the same bounded exact-symbol listing read",async()=>{
 vi.setSystemTime(now+42);
 mocks.listing.mockResolvedValueOnce({session:"2026-12-18",rows:[
  {symbol:"FICT",sector:"Manufacturing",industry:{sic:"2834",description:"Pharmaceutical preparations"}},
  {symbol:"NVDA",sector:"Manufacturing"},
  {symbol:"NOTASKED",sector:"Finance"},
 ]});
 mocks.alpaca.mockResolvedValueOnce({});
 const response=await POST(request({symbols:["FICT","NVDA","UNKNOWN"]}));
 const body=await response.json();
 expect(body.businessGroups).toEqual({FICT:"health",NVDA:"tech"});
 expect(mocks.listing).toHaveBeenCalledTimes(1);
 expect(mocks.alpaca).toHaveBeenCalledExactlyOnceWith(["FICT","NVDA"],"delayed_sip");
});
