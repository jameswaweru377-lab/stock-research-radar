import {beforeEach,describe,expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({owner:vi.fn(),privateSite:vi.fn(),alpaca:vi.fn(),finnhub:vi.fn(),listing:vi.fn()}));
vi.mock("next/cache",()=>({unstable_cache:(fn:unknown)=>fn}));
vi.mock("../../../../lib/private-session",()=>({accessCookie:"radar-access",ownerFor:mocks.owner,privateEnabled:mocks.privateSite}));
vi.mock("../../../../lib/studio/news",async(importOriginal)=>({...await importOriginal<typeof import("../../../../lib/studio/news")>(),getNewsEvidence:mocks.alpaca}));
vi.mock("../../../../lib/studio/finnhub-evidence-server",()=>({ownerFinnhubEvidence:mocks.finnhub}));
vi.mock("../../../../lib/market/listing-snapshot.server",()=>({readListingSymbols:mocks.listing}));
import {GET} from "./route";
const request=(query="symbol=SOUN&include=finnhub",headers:Record<string,string>={})=>new Request("https://radar.example/api/market/symbol-news?"+query,{headers:{cookie:"radar-access=token",...headers}});
beforeEach(()=>{
 vi.resetAllMocks();
 mocks.privateSite.mockReturnValue(true);mocks.owner.mockResolvedValue({id:"owner"});
 mocks.listing.mockResolvedValue({rows:[{symbol:"SOUN",name:"SoundHound AI Inc"}]});
 mocks.alpaca.mockResolvedValue({status:"ok",items:[],retrievedAt:null});
 mocks.finnhub.mockResolvedValue([{category:"company-news",status:"empty",rows:[],retrievedAt:null}]);
});
describe("owner stock news",()=>{
 it("rejects cross-site, unauthorized, malformed or unlisted symbols before calling either provider",async()=>{
  expect((await GET(request(undefined,{"sec-fetch-site":"cross-site"}))).status).toBe(403);
  expect((await GET(request(undefined,{origin:"https://other.example"}))).status).toBe(403);
  mocks.owner.mockResolvedValueOnce(null);
  expect((await GET(request())).status).toBe(401);
  for(const query of ["symbol=SOUN&symbol=SOUN","symbol=SOUN&include=market","symbol=soun&include=finnhub","symbol=SOUN&include=finnhub&other=x"])expect((await GET(request(query))).status).toBe(400);
  mocks.listing.mockResolvedValueOnce({rows:[]});
  expect((await GET(request())).status).toBe(404);
  mocks.listing.mockResolvedValueOnce(null);
  expect((await GET(request())).status).toBe(503);
  expect(mocks.alpaca).not.toHaveBeenCalled();
  expect(mocks.finnhub).not.toHaveBeenCalled();
 });
 it("calls only the selected stock and company-news category, with independent feed failure",async()=>{
  mocks.alpaca.mockRejectedValueOnce(Error("provider unavailable"));
  const result=await GET(request());
  expect(result.status).toBe(200);
  expect(result.headers.get("Cache-Control")).toContain("private, no-store");
  expect(await result.json()).toMatchObject({symbol:"SOUN",alpaca:{status:"unavailable"},finnhub:{status:"empty"},items:[]});
  expect(mocks.alpaca).toHaveBeenCalledExactlyOnceWith(["SOUN"]);
  expect(mocks.finnhub).toHaveBeenCalledExactlyOnceWith("SOUN","news","company-news");
  mocks.finnhub.mockRejectedValueOnce(Error("provider unavailable"));
  expect(await (await GET(request())).json()).toMatchObject({alpaca:{status:"empty"},finnhub:{status:"unavailable"}});
 });
 it("skips Finnhub only when distinct timely primary catalysts include a high-impact event",async()=>{
  const item=(headline:string,id:string)=>({id,headline,summary:"",publishedAt:new Date(Date.now()-3600_000).toISOString(),source:"Wire",url:"https://example.com/"+id,symbols:["SOUN"],category:"earnings",material:true});
  mocks.alpaca.mockResolvedValue({status:"ok",items:[item("SoundHound reports quarterly results","a"),item("SoundHound wins major supply contract","b")],retrievedAt:null});
  expect(await (await GET(request())).json()).toMatchObject({items:[{priority:"high"},{priority:"high"}],finnhub:{status:"not-needed"}});
  expect(mocks.finnhub).not.toHaveBeenCalled();
 });
 it("uses Finnhub when primary only has routine headlines",async()=>{
  mocks.alpaca.mockResolvedValue({status:"ok",items:[{headline:"SoundHound shares rise",publishedAt:new Date().toISOString(),source:"Wire",symbols:["SOUN"],category:"other",material:false}],retrievedAt:null});
  await GET(request());
  expect(mocks.finnhub).toHaveBeenCalledOnce();
 });
 it("preserves the existing Alpaca-only endpoint",async()=>{
  const result=await GET(request("symbol=SOUN"));
  expect(await result.json()).toMatchObject({status:"ok",items:[]});
  expect(mocks.finnhub).not.toHaveBeenCalled();
  expect(mocks.listing).not.toHaveBeenCalled();
 });
});
