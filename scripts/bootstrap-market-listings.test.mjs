import {expect,it} from "vitest";
import {verifyPage,verifyLookup} from "./bootstrap-market-listings.mjs";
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

it("verifies exact quote equality between search and the new bounded index",()=>{
 const row={symbol:"NVDA",sector:"Technology",session:{date:session,close:138.81,change:-7.81,volume:345830000}};
 const search={generatedAt:session+"T21:30:00Z",rows:[row]};
 const detail={lookupVersion:2,session,generatedAt:search.generatedAt,rows:[{...row,cik:"0001045810"}],peers:[{symbol:"AMD",sector:"Technology"}]};
 expect(verifyLookup(detail,search,session)).toMatchObject({quoteParity:true,secAssociation:true,peerCount:1});
 expect(()=>verifyLookup({...detail,rows:[{...row,session:{...row.session,close:136.52}}]},search,session)).toThrow();
 expect(()=>verifyLookup({...detail,rows:[row]},search,session)).toThrow("NVDA SEC association");
 expect(()=>verifyLookup({...detail,lookupVersion:1},search,session)).toThrow();
});

import {deploymentSecrets,missingSecConfig} from "./bootstrap-market-listings.mjs";
it("deploys with no or partial SEC config, warns by name, and keeps required credentials mandatory",()=>{
 const required={ALPACA_API_KEY:"test",ALPACA_API_SECRET:"test",MARKET_LISTINGS_REFRESH_TOKEN:"test",MARKET_LISTINGS_HEALTH_TOKEN:"test"};
 const sec={RADAR_SEC_LIMIT_TOKEN:"test",SEC_USER_AGENT:"test",SUPABASE_URL:"test",SUPABASE_PUBLISHABLE_KEY:"test"};
 for(const name of Object.keys(sec)){
  const env={...required,...sec,[name]:" "};const warnings=[];
  const result=deploymentSecrets(env,message=>warnings.push(message));
  // A usable SEC_USER_AGENT is still passed on alone: momentum profitability needs only that.
  expect(result).toEqual({...required,RADAR_SEC_ASSOCIATIONS_ENABLED:"false",RADAR_STUDIO_REPORT_ENABLED:"false",...(name==="SEC_USER_AGENT"?{}:{SEC_USER_AGENT:"test"})});
  expect(warnings).toEqual([expect.stringContaining(name)]);
 }
 expect(missingSecConfig({})).toHaveLength(4);
 expect(deploymentSecrets({...required,...sec},()=>{})).toMatchObject({...sec,RADAR_SEC_ASSOCIATIONS_ENABLED:"true"});
 expect(()=>deploymentSecrets({...sec},()=>{})).toThrow("Missing ALPACA_API_KEY");
});
it("verifies quote parity and peers without SEC only when explicitly disabled",()=>{
 const row={symbol:"NVDA",sector:"Technology",session:{date:session,close:100,change:1,volume:1000}};
 const search={generatedAt:session+"T21:30:00Z",rows:[row]};
 const detail={lookupVersion:2,session,generatedAt:search.generatedAt,rows:[row],peers:[]};
 expect(verifyLookup(detail,search,session,{secEnabled:false})).toMatchObject({quoteParity:true,secAssociation:false});
 expect(()=>verifyLookup({...detail,rows:[{...row,cik:"0001045810"}]},search,session,{secEnabled:false})).toThrow("unexpectedly exposed");
 expect(()=>verifyLookup({...detail,rows:[{...row,session:{...row.session,close:99}}]},search,session,{secEnabled:false})).toThrow("verification failed");
});

import {fillIndustries} from "./bootstrap-market-listings.mjs";
it("accepts industry peers only when every peer shares the company's SEC industry code",()=>{
 const storage={sic:"3572",description:"Computer Storage Devices"};
 const row={symbol:"NVDA",sector:"Technology",industry:{sic:"3674",description:"Semiconductors"},session:{date:session,close:100,change:1,volume:1000}};
 const search={generatedAt:session+"T21:30:00Z",rows:[row]};
 const detail={lookupVersion:2,session,generatedAt:search.generatedAt,rows:[{...row,cik:"0001045810"}],peerBasis:"industry",peers:[{symbol:"AMD",sector:"Technology",industry:{sic:"3674",description:"Semiconductors"}}]};
 expect(verifyLookup(detail,search,session)).toMatchObject({peerCount:1});
 expect(()=>verifyLookup({...detail,peers:[{symbol:"WDC",sector:"Technology",industry:storage}]},search,session)).toThrow();
});
it("fills SEC industry codes in rounds, attaches once at the end, and skips when SEC links are off",async()=>{
 const reply=(status,body)=>({ok:status<300,status,json:async()=>body});
 const calls=[];let left=3;
 const call=async attach=>{calls.push(attach);left=Math.max(0,left-1);return reply(200,{status:"ok",remaining:left,attached:attach});};
 expect(await fillIndustries(call,{rounds:10,log:()=>{}})).toMatchObject({status:"ok",attached:true});
 expect(calls).toEqual([false,false,false,true]);
 expect(await fillIndustries(async()=>reply(409,{status:"disabled"}),{log:()=>{}})).toBeNull();
 await expect(fillIndustries(async()=>reply(500,{status:"failed"}),{log:()=>{}})).rejects.toThrow("Industry lookup");
});
