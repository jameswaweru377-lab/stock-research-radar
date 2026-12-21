import {afterEach,expect,it,vi} from "vitest";
const {snapshots,reading,privateSite}=vi.hoisted(()=>({snapshots:vi.fn(),reading:vi.fn(),privateSite:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled:privateSite}));
vi.mock("@/lib/market/alpaca",()=>({getAlpacaSnapshots:snapshots,readAlpacaSnapshots:reading,parseMarketSymbols:()=>["AAPL"]}));
import {GET} from "./route";
afterEach(()=>vi.resetAllMocks());
it("keeps additional snapshot fields private without changing the existing public quote contract",async()=>{
 const quote={symbol:"AAPL",price:100,marketEvidence:{source:"Alpaca IEX snapshot"}};
 reading.mockResolvedValue({quotes:{AAPL:quote},liveFeedFailed:false});
 privateSite.mockReturnValue(false);
 const request=new Request("https://example.test/api/market/quotes?symbols=AAPL");
 expect((await (await GET(request)).json()).quotes.AAPL).toEqual({symbol:"AAPL",price:100});
 privateSite.mockReturnValue(true);
 expect((await (await GET(request)).json()).quotes.AAPL).toEqual(quote);
});
it("returns a stable generic error instead of provider exception details",async()=>{
 const log=vi.spyOn(console,"error").mockImplementation(()=>{});
 reading.mockRejectedValue(new Error("internal provider detail"));
 try{
  const response=await GET(new Request("https://example.test/api/market/quotes?symbols=AAPL"));
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({status:"unavailable",code:"QUOTES_UNAVAILABLE",reason:"Market data is temporarily unavailable. Try again later."});
  expect(log).toHaveBeenCalledWith("[market-api]","QUOTES_UNAVAILABLE","internal provider detail");
 }finally{log.mockRestore();}
});
it("tells the page when the live feed failed so it can ask again soon",async()=>{
 privateSite.mockReturnValue(true);
 reading.mockResolvedValue({quotes:{AAPL:{symbol:"AAPL",price:100,feed:"delayed_sip",marketEvidence:{feed:"delayed_sip"}}},liveFeedFailed:true});
 const body=await (await GET(new Request("https://example.test/api/market/quotes?symbols=AAPL"))).json();
 expect(body.liveFeedFailed).toBe(true);
 expect(body.notes.at(-1)).toContain("live IEX request failed");
 reading.mockResolvedValue({quotes:{AAPL:{symbol:"AAPL",price:100}},liveFeedFailed:false});
 expect((await (await GET(new Request("https://example.test/api/market/quotes?symbols=AAPL"))).json()).liveFeedFailed).toBeUndefined();
});

it("reports the actual oldest completed snapshot retrieval rather than response time",async()=>{
 reading.mockResolvedValue({quotes:{AAPL:{symbol:"AAPL",marketEvidence:{retrievedAt:"2026-12-21T15:22:01Z"}},NVDA:{symbol:"NVDA",marketEvidence:{retrievedAt:"2026-12-21T15:22:00Z"}}},liveFeedFailed:false});
 expect((await (await GET(new Request("https://example.test/api/market/quotes?symbols=AAPL"))).json()).retrievedAt).toBe("2026-12-21T15:22:00Z");
});
