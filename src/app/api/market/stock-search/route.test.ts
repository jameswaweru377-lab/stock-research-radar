import {beforeEach,expect,it,vi} from "vitest";
vi.mock("@/lib/private-session",()=>({privateEnabled:vi.fn()}));
vi.mock("@/lib/market/listing-snapshot.server",()=>({readListingPage:vi.fn()}));
import {privateEnabled} from "@/lib/private-session";
import {readListingPage} from "@/lib/market/listing-snapshot.server";
import {GET} from "./route";
const url="https://radar.test/api/market/stock-search";
beforeEach(()=>{vi.resetAllMocks();vi.mocked(privateEnabled).mockReturnValue(true);});
it("validates input and private mode before listing lookup",async()=>{
 for(const query of ["","?q=","?q=A&q=B","?q=!!","?q=A&extra=1"]){
  expect((await GET(new Request(url+query))).status).toBe(400);
 }
 vi.mocked(privateEnabled).mockReturnValue(false);
 expect((await GET(new Request(url+"?q=F"))).status).toBe(403);
 expect(readListingPage).not.toHaveBeenCalled();
});
it("searches cached listings, returns only name, ticker, exchange and safe exact match",async()=>{
 vi.mocked(readListingPage).mockResolvedValue({session:"2026-12-21",matches:1,rows:[{symbol:"F",name:"Ford Motor Co.",exchange:"NYSE",marketCap:100}]} as Awaited<ReturnType<typeof readListingPage>>);
 const r=await GET(new Request(url+"?q=f"));
 expect(r.status).toBe(200);
 expect(r.headers.get("cache-control")).toContain("no-store");
 expect(await r.json()).toEqual({status:"ok",session:"2026-12-21",results:[{symbol:"F",name:"Ford Motor Co.",exchange:"NYSE"}],directSymbol:"F"});
 expect(readListingPage).toHaveBeenCalledTimes(1);
});
it("distinguishes unavailable listing snapshot from no match",async()=>{
 vi.mocked(readListingPage).mockResolvedValueOnce(null).mockResolvedValueOnce({session:"2026-12-21",matches:0,rows:[]} as Awaited<ReturnType<typeof readListingPage>>);
 expect((await GET(new Request(url+"?q=missing"))).status).toBe(503);
 expect(await (await GET(new Request(url+"?q=missing"))).json()).toMatchObject({status:"ok",results:[],directSymbol:null});
});
