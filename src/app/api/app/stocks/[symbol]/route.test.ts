import {beforeEach,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor,readListingDetails,readQualityRank}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn(),readListingDetails:vi.fn(),readQualityRank:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
vi.mock("@/lib/market/listing-snapshot.server",()=>({readListingDetails,readQualityRank}));
import {GET} from "./route";
const row={symbol:"NVDA",name:"NVIDIA Corporation",exchange:"Nasdaq",sector:"Technology",marketCap:4.5e12,marketCapAsOf:"2026-12-22",cik:"1"};
const listing=(rows:unknown[]=[row])=>({session:"2026-12-22",rows});
const rank={asof:"2026-11-30",stocks:1500,row:{score:88,raw:{pe:41.2,revenue_growth:0.62,trend_12_1:0.3,op_margin_on_assets:0.5}}};
const get=(symbol="NVDA",headers:Record<string,string>={})=>GET(new Request("https://example.test/api/app/stocks/"+encodeURIComponent(symbol),{headers:{cookie:"radar-access=a.b.c",origin:"https://example.test",...headers}}),{params:Promise.resolve({symbol})});
beforeEach(()=>{
 vi.resetAllMocks();
 privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"owner"});
 readListingDetails.mockResolvedValue(listing());readQualityRank.mockResolvedValue(rank);
});
const refused=async(response:Response,status:number)=>{
 expect(response.status).toBe(status);
 expect(await response.json()).toEqual({error:expect.any(String)});
 expect(response.headers.get("cache-control")).toBe("private, no-store");
};
it("returns the saved listing and quality figures unchanged",async()=>{
 const response=await get();
 expect(response.status).toBe(200);
 expect(response.headers.get("cache-control")).toBe("private, no-store");
 expect(await response.json()).toEqual({symbol:"NVDA",name:"NVIDIA Corporation",sector:"Technology",marketCap:4.5e12,marketCapAsOf:"2026-12-22",session:"2026-12-22",
  quality:{asof:"2026-11-30",score:88,stocks:1500,pe:41.2,revenueGrowth:0.62}});
 expect(ownerFor).toHaveBeenCalledWith("a.b.c");
});
it("reports missing figures as null, never zero",async()=>{
 readListingDetails.mockResolvedValue(listing([{symbol:"NVDA",name:"NVIDIA Corporation",exchange:"Nasdaq"}]));
 readQualityRank.mockResolvedValue({...rank,row:null});
 expect(await (await get()).json()).toMatchObject({sector:null,marketCap:null,marketCapAsOf:null,quality:{score:null,pe:null,revenueGrowth:null}});
 readQualityRank.mockResolvedValue(null);
 expect(await (await get()).json()).toMatchObject({quality:null});
});
it("refuses a site that is not private and a foreign origin",async()=>{
 await refused(await get("NVDA",{origin:"https://evil.test"}),403);
 await refused(await get("NVDA",{"sec-fetch-site":"cross-site"}),403);
 privateEnabled.mockReturnValue(false);
 await refused(await get(),403);
 expect(readListingDetails).not.toHaveBeenCalled();
});
it("requires exactly one cookie belonging to the owner",async()=>{
 ownerFor.mockResolvedValue(null);
 await refused(await get(),401);
 ownerFor.mockResolvedValue({id:"owner"});
 await refused(await get("NVDA",{cookie:"radar-access=a.b.c; radar-access=x.y.z"}),401);
 expect(readListingDetails).not.toHaveBeenCalled();
});
it.each(["not$valid","nvda","A".repeat(16)])("refuses the symbol %s",async symbol=>{
 await refused(await get(symbol),400);
 expect(readListingDetails).not.toHaveBeenCalled();
});
it("finds a share class written with a dash",async()=>{
 readListingDetails.mockResolvedValue(listing([{...row,symbol:"BRK.B",name:"Berkshire Hathaway Inc."}]));
 expect(await (await get("BRK-B")).json()).toMatchObject({symbol:"BRK.B",name:"Berkshire Hathaway Inc."});
 expect(readListingDetails).toHaveBeenCalledWith("BRK.B");
 expect(readQualityRank).toHaveBeenCalledWith("BRK.B");
});
it("tells an unlisted stock apart from an unavailable list",async()=>{
 readListingDetails.mockResolvedValue(listing([]));
 await refused(await get(),404);
 readListingDetails.mockResolvedValue(null);
 await refused(await get(),503);
});
it("answers 503 when sign-in cannot be checked",async()=>{
 ownerFor.mockRejectedValue(new Error("down"));
 await refused(await get(),503);
});
