import {expect,it,vi} from "vitest";
import {readExtendedPage} from "./extended-listings.server";
it("only calls the listings service, requests a stored page, and rejects oversized responses",async()=>{
 const fetcher=vi.fn(async(request:Request)=>{expect(new URL(request.url).searchParams.get("mode")).toBe("after-hours");return Response.json({version:1,phase:"after-hours",asOf:"2026-12-04T23:00:00Z",rows:[]});});
 expect(await readExtendedPage("after-hours",{q:"NVDA",page:"2"},{fetch:fetcher})).toMatchObject({rows:[]});
 expect(fetcher).toHaveBeenCalledTimes(1);
 expect(await readExtendedPage("after-hours",{}, {fetch:async()=>new Response("{}",{headers:{"content-length":"300000"}})})).toBeNull();
});
