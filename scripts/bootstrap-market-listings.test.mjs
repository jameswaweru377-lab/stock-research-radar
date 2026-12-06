import {expect,it} from "vitest";
import {verifyPage} from "./bootstrap-market-listings.mjs";
const session="2026-12-04";
const page={version:1,session,generatedAt:"2026-12-04T21:30:00Z",total:13270,covered:12000,requests:54,page:1,pages:443,matches:13270,rows:Array.from({length:30},(_,i)=>({symbol:"X"+i,session:{date:session,close:100}}))};
it("rejects stale or under-covered snapshots and empty pages",()=>{
 expect(verifyPage(page,session)).toMatchObject({total:13270,covered:12000,rows:30});
 for(const patch of [{session:"2026-12-03"},{covered:100},{total:500},{rows:[]},{page:2}])expect(()=>verifyPage({...page,...patch},session)).toThrow();
});
it("requires NVDA with current session data in search, not a generic 200",()=>{
 const search={...page,matches:1,pages:1,rows:[{symbol:"NVDA",session:{date:session,close:100}}]};
 expect(verifyPage(search,session,{search:true}).rows).toBe(1);
 expect(()=>verifyPage({...search,rows:[{symbol:"NO",session:{date:session,close:100}}]},session,{search:true})).toThrow();
});
