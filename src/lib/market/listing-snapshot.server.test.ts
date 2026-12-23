import {expect,it,vi} from "vitest";
import {readListingPage,readEtfListings,readListingScreen,readListingSymbols,readListingDetails,readStrongSnapshot} from "./listing-snapshot.server";
import {parseMarketQuery} from "../studio/market-screener";

const meta={version:1,session:"2026-12-04",generatedAt:"2026-12-04T21:30:00Z",total:13270,covered:10000,requests:54,source:"SIP",financialAvailable:false,exchanges:["NYSE"]};
it("reads a single snapshot slice from the trusted worker and never calls a provider on missing configuration or failure",async()=>{
 const fetcher=vi.fn<typeof fetch>(async()=>Response.json({...meta,rows:[],page:1,pages:443,matches:13270}));
 expect(await readListingPage("NVDA",1)).toBeNull();expect(fetcher).not.toHaveBeenCalled();
 expect(await readListingPage("NVDA",1,{fetch:fetcher})).toMatchObject({total:13270});expect(fetcher).toHaveBeenCalledTimes(1);
 expect((fetcher.mock.calls[0][0] as Request).url).toBe("https://market-listings.internal/listings?q=NVDA&page=1");
 expect((fetcher.mock.calls[0][0] as Request).headers.has("Authorization")).toBe(false);
 fetcher.mockResolvedValue(new Response("unavailable",{status:503}));expect(await readListingScreen(parseMarketQuery({mode:"history"}),{fetch:fetcher})).toBeNull();expect(fetcher).toHaveBeenCalledTimes(3);
});

it("accepts only the versioned exact-symbol response, not an older worker's page-one fallback",async()=>{
 const fetcher=vi.fn<typeof fetch>(async()=>Response.json({...meta,rows:[{symbol:"AAPL"}],page:1}));
 expect(await readListingSymbols(["NVDA"],{fetch:fetcher})).toBeNull();
 fetcher.mockResolvedValue(new Response(JSON.stringify({...meta,lookupVersion:2,rows:[{symbol:"NVDA"}],peers:[{symbol:"AMD"}]})));
 expect(await readListingDetails("NVDA",{fetch:fetcher})).toMatchObject({rows:[{symbol:"NVDA"}],peers:[{symbol:"AMD"}]});
 expect((fetcher.mock.calls.at(-1)?.[0] as Request).url).toContain("peer=NVDA");
 expect(await readListingSymbols(["NVDA","INVALID!"],{fetch:fetcher})).toBeNull();
 expect(fetcher).toHaveBeenCalledTimes(2);
});

it("retries a cold 5xx or timeout once with a fresh signal, not a 4xx or oversized body",async()=>{
 const good=()=>Response.json({...meta,rows:[]});
 for(const failure of [()=>new Response("cold",{status:503}),()=>{throw new DOMException("timed out","TimeoutError");}]){
  const fetcher=vi.fn<typeof fetch>().mockImplementationOnce(async()=>failure()).mockImplementationOnce(async()=>good());
  expect(await readListingPage("NVDA",1,{fetch:fetcher})).toMatchObject({total:13270});
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect((fetcher.mock.calls[0][0] as Request).signal).not.toBe((fetcher.mock.calls[1][0] as Request).signal);
 }
 for(const response of [new Response("bad",{status:404}),new Response("large",{headers:{"content-length":"256001"}})]){
  const fetcher=vi.fn<typeof fetch>().mockResolvedValue(response);
  expect(await readListingPage("NVDA",1,{fetch:fetcher})).toBeNull();expect(fetcher).toHaveBeenCalledTimes(1);
 }
});

it("forwards your own screener filters to the listings worker",async()=>{
 const fetcher=vi.fn<typeof fetch>(async()=>new Response("unavailable",{status:404}));
 await readListingScreen(parseMarketQuery({mode:"history",fk1:"roe",fo1:"min",fv1:"20"}),{fetch:fetcher});
 expect(new URL((fetcher.mock.calls[0][0] as Request).url).searchParams.get("f")).toBe("roe:min:20");
 await readListingScreen(parseMarketQuery({mode:"history"}),{fetch:fetcher});
 expect(new URL((fetcher.mock.calls[1][0] as Request).url).searchParams.has("f")).toBe(false);
});

it("rejects a stale listings service that returns unfiltered stocks for the ETF route",async()=>{
 const fetcher=vi.fn<typeof fetch>(async()=>Response.json({...meta,rows:[{symbol:"NVDA"}],page:1,pages:1,matches:1}));
 expect(await readEtfListings("",1,{key:"change",asc:false},{fetch:fetcher})).toBeNull();
 fetcher.mockResolvedValue(Response.json({...meta,etfVersion:1,etfTotal:1,rows:[{symbol:"SPY",etf:true}],page:1,pages:1,matches:1}));
 expect(await readEtfListings("",1,{key:"change",asc:false},{fetch:fetcher})).toMatchObject({etfTotal:1,rows:[{symbol:"SPY",etf:true}]});
});

it("propagates the saved Strong session independently of the server clock",async()=>{
 const binding={fetch:vi.fn(async()=>Response.json({version:1,session:"2026-12-17",symbols:["ABC"],
  rows:[],day:{up:[{symbol:"ABC",name:"ABC",price:50,percentChange:2}],down:[]}}))};
 const snapshot=await readStrongSnapshot(binding);
 expect(snapshot.session).toBe("2026-12-17");
 expect(snapshot.day.up).toHaveLength(1);
});

it("never presents an older worker's unfiltered results as a new historical trend",async()=>{
 const response={...meta,table:{rows:[{symbol:"NVDA"}],total:1}};
 const fetcher=vi.fn<typeof fetch>(async()=>Response.json(response));
 const query=parseMarketQuery({f:"twoYear:min:0.01"});
 expect(await readListingScreen(query,{fetch:fetcher})).toBeNull();
 expect(new URL((fetcher.mock.calls[0][0] as Request).url).searchParams.get("f")).toBe("twoYear:min:0.01");
 fetcher.mockResolvedValueOnce(Response.json({...response,trendCoverage:{status:"pending",total:10000,processed:0,available:{}},table:{rows:[],total:0}}));
 expect(await readListingScreen(query,{fetch:fetcher})).toMatchObject({trendCoverage:{status:"pending"},table:{total:0}});
});
