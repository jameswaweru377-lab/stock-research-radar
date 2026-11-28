import { describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import { getUniverseNews } from "../../../../lib/studio/universe";
vi.mock("../../../../lib/studio/universe",()=>({getUniverseNews:vi.fn()}));
describe("fixed research news check",()=>{
 it("rejects caller-selected symbols and cache-busting parameters before loading upstream",async()=>{
   vi.mocked(getUniverseNews).mockReset();
   for(const query of ["?symbols=TSLA","?refresh=1","?cacheBust=1"]){
    expect((await GET(new Request("https://example.com/api/studio/news-monitor"+query))).status).toBe(400);
   }
   expect(getUniverseNews).not.toHaveBeenCalled();
 });
 it("returns bounded normalized evidence and fails closed without leaking provider errors",async()=>{
   vi.mocked(getUniverseNews).mockReset().mockResolvedValueOnce({status:"ok",source:"Alpaca News",retrievedAt:"2026-11-29T01:00:00Z",reason:"Bounded page.",items:[]}).mockRejectedValueOnce(new Error("private network detail"));
   const request=new Request("https://example.com/api/studio/news-monitor");
   const first=await GET(request);
   expect(first.headers.get("Cache-Control")).toBe("no-store");
   expect(await first.json()).toMatchObject({status:"ok",items:[]});
   const failed=await GET(request);expect(failed.status).toBe(503);
   expect(await failed.text()).not.toContain("private network detail");
 });
});
