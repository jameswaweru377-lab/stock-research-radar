import {afterEach,expect,it,vi} from "vitest";
const {snapshots,privateSite}=vi.hoisted(()=>({snapshots:vi.fn(),privateSite:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled:privateSite}));
vi.mock("@/lib/market/alpaca",()=>({getAlpacaSnapshots:snapshots,parseMarketSymbols:()=>["AAPL"]}));
import {GET} from "./route";
afterEach(()=>vi.resetAllMocks());
it("keeps additional snapshot fields private without changing the existing public quote contract",async()=>{
 const quote={symbol:"AAPL",price:100,marketEvidence:{source:"Alpaca IEX snapshot"}};
 snapshots.mockResolvedValue({AAPL:quote});
 privateSite.mockReturnValue(false);
 const request=new Request("https://example.test/api/market/quotes?symbols=AAPL");
 expect((await (await GET(request)).json()).quotes.AAPL).toEqual({symbol:"AAPL",price:100});
 privateSite.mockReturnValue(true);
 expect((await (await GET(request)).json()).quotes.AAPL).toEqual(quote);
});
it("returns a stable generic error instead of provider exception details",async()=>{
 const log=vi.spyOn(console,"error").mockImplementation(()=>{});
 snapshots.mockRejectedValue(new Error("internal provider detail"));
 try{
  const response=await GET(new Request("https://example.test/api/market/quotes?symbols=AAPL"));
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({status:"unavailable",code:"QUOTES_UNAVAILABLE",reason:"Market data is temporarily unavailable. Try again later."});
  expect(log).toHaveBeenCalledWith("[market-api]","QUOTES_UNAVAILABLE","internal provider detail");
 }finally{log.mockRestore();}
});
