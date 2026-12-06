import {expect,it,vi} from "vitest";
import {readListingPage,readListingScreen} from "./listing-snapshot.server";
import {parseMarketQuery} from "../studio/market-screener";
const token="snapshot-reader-abcdefghijklmnopqrstuvwxyz";
const meta={version:1,session:"2026-12-04",generatedAt:"2026-12-04T21:30:00Z",total:13270,covered:10000,requests:54,source:"SIP",financialAvailable:false,exchanges:["NYSE"]};
it("reads a single snapshot slice from the trusted worker and never calls a provider on missing configuration or failure",async()=>{
 const fetcher=vi.fn<typeof fetch>(async()=>Response.json({...meta,rows:[],page:1,pages:443,matches:13270}));
 expect(await readListingPage("NVDA",1,{NODE_ENV:"test"},fetcher)).toBeNull();expect(fetcher).not.toHaveBeenCalled();
 expect(await readListingPage("NVDA",1,{NODE_ENV:"test",MARKET_LISTINGS_SNAPSHOT_TOKEN:token},fetcher)).toMatchObject({total:13270});expect(fetcher).toHaveBeenCalledTimes(1);
 expect(String(fetcher.mock.calls[0][0])).toBe("https://radar-market-listings.jameswaweru377.workers.dev/listings?q=NVDA&page=1");
 fetcher.mockResolvedValue(new Response("unavailable",{status:503}));expect(await readListingScreen(parseMarketQuery({mode:"history"}),{NODE_ENV:"test",MARKET_LISTINGS_SNAPSHOT_TOKEN:token},fetcher)).toBeNull();expect(fetcher).toHaveBeenCalledTimes(2);
});
