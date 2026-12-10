import {expect,it} from "vitest";
import {reportedShares,sessionNews} from "./issuer";
const now=new Date("2026-12-04T22:00:00Z");
it("only uses actual DEI shares, rejecting conflicting and future observations",()=>{
 const sample={end:"2026-11-30",filed:"2026-12-01",val:120000,form:"10-Q",accn:"0000000001-26-000001"};
 const payload=(shares:unknown[])=>({cik:1,facts:{dei:{EntityCommonStockSharesOutstanding:{units:{shares}}}}});
 expect(reportedShares(payload([sample]),"0000000001",now)).toMatchObject({value:120000,asOf:"2026-11-30",status:"ok"});
 expect(reportedShares(payload([sample,{...sample,val:130000}]),"0000000001",now).status).toBe("unavailable");
 expect(reportedShares(payload([{...sample,filed:"2026-12-05"}]),"0000000001",now).status).toBe("unavailable");
});
it("does not turn an incomplete news page into no news",()=>{
 const e={status:"ok" as const,source:"Alpaca News",retrievedAt:now.toISOString(),reason:"Limited to one page; additional articles may exist.",items:[]};
 expect(sessionNews(e,"NVDA","2026-12-04",now).status).toBe("unavailable");
 expect(sessionNews({...e,reason:"No matching news"},"NVDA","2026-12-04",now).value).toBe(0);
});
