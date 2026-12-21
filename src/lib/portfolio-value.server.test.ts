import {expect,it,vi} from "vitest";
import {enrichSnowflakeValue} from "./portfolio-value.server";
import {portfolioSnowflake,type SnowflakeEvidence} from "./portfolio-snowflake";
import type {Holding} from "./personal-holdings";
import type {AlpacaCorporateActionResult} from "./market/alpaca-corporate-actions";
const row=(n:number,close:number)=>({symbol:"C"+n,issuer:String(n).padStart(10,"0"),close});
const [focal,...peers]=[row(1,40),row(2,20),row(3,40),row(4,60)];
const base=(n:number,value:number|null)=>({issuer:row(n,0).issuer,value,growth:null,profitability:null,health:null});
const evidence:SnowflakeEvidence={session:"2026-12-18",generatedAt:"",source:"fixture",fiscalYear:"CY2025",balanceSheet:null,fundamentalsFetchedAt:null,
 issuers:{C1:base(1,null),C8:base(8,80)},valueCandidates:{C1:{focal,peers}}};
const annual={eps:2,latestEnd:"2026-07-03",filed:"2026-08-01",sourceUrl:"https://www.sec.gov/fixture",splitHints:[]};
const noActions=async(symbols:readonly string[]):Promise<Record<string,AlpacaCorporateActionResult>>=>Object.fromEntries(symbols.map(symbol=>[symbol,{status:"empty",source:"Alpaca corporate actions",symbol,start:"2026-01-01",end:"2026-12-18",retrievedAt:"2026-12-19T10:00:00Z",reason:"fixture",events:[]} satisfies AlpacaCorporateActionResult]));
const holding=(label:string,valueCents:number)=>({label,valueCents} as Holding);
it("fills only the missing value using three comparable full-year peer EPS values and clears the unchanged coverage threshold",async()=>{
 const scored=await enrichSnowflakeValue(evidence,async(_cik,_symbol,cutoff)=>{
  expect(cutoff).toBe(Date.parse("2026-12-18T00:00:00Z"));
  return annual;
 },noActions);
 expect(scored.issuers.C1.value).toBe(50);
 expect(scored.issuers.C8).toEqual(evidence.issuers.C8);
 expect(scored.valueFilings?.C1.peers.map(x=>x.symbol)).toEqual(["C2","C3","C4"]);
 const holdings=[holding("C1",17),holding("C8",46),holding("not verified",37)];
 expect(portfolioSnowflake(holdings,evidence.issuers).axes.value).toMatchObject({coverage:.46,score:null});
 expect(portfolioSnowflake(holdings,scored.issuers).axes.value).toMatchObject({coverage:.63});
});
it("requires all three valid peer filings and refuses old periods and duplicate peers",async()=>{
 const bad=await enrichSnowflakeValue(evidence,async(_id,symbol)=>symbol==="C4"?{...annual,latestEnd:"2025-12-31"}:annual,noActions);
 expect(bad.issuers.C1.value).toBeNull();
 const duplicate=await enrichSnowflakeValue({...evidence,valueCandidates:{C1:{focal,peers:[peers[0],peers[0],peers[1]]}}},async()=>annual,noActions);
 expect(duplicate.issuers.C1.value).toBeNull();
});

it("uses normalized EPS for the entire comparison and withholds an unverified cohort",async()=>{
 const splitActions=async(symbols:readonly string[])=>{
  const r=await noActions(symbols);
  r.C1={...r.C1,status:"ok",events:[{id:"split",type:"forward split",processDate:"2026-11-19",effectiveDate:"2026-11-20",effectiveDateKind:"ex-date",relatedSymbol:null,newRate:8,oldRate:1,payableDate:null,cashRateUsd:null}]};
  return r;
 };
 const research=async(_cik:string,symbol:string)=>symbol==="C1"?{...annual,eps:16,splitHints:[{date:"2026-11-19",ratio:8}]}:annual;
 const adjusted=await enrichSnowflakeValue(evidence,research,splitActions);
 expect(adjusted.issuers.C1.value).toBe(50);
 expect(adjusted.valueFilings?.C1.adjustment?.factor).toBe(8);
 expect((await enrichSnowflakeValue(evidence,research,noActions)).issuers.C1.value).toBeNull();
});

it("reports the actual annual fallback blocker without masking other axes",async()=>{
 const original={...evidence,reasons:{C1:{value:"shares-incompatible",growth:"sales-missing"}}} satisfies SnowflakeEvidence;
 const unavailable=await enrichSnowflakeValue(original,async()=>annual,async()=>({}));
 expect(unavailable.reasons?.C1).toEqual({value:"value-share-basis-unverified",growth:"sales-missing"});
 const unavailablePeer=await enrichSnowflakeValue(original,async(_id,symbol)=>symbol==="C4"?null:annual,noActions);
 expect(unavailablePeer.reasons?.C1?.value).toBe("value-filing-peers-insufficient");
 const noFiling=await enrichSnowflakeValue(original,async(_id,symbol)=>symbol==="C1"?null:annual,noActions);
 expect(noFiling.reasons?.C1?.value).toBe("value-filing-unverified");
 const recovered=await enrichSnowflakeValue(original,async()=>annual,noActions);
 expect(recovered.reasons?.C1).toEqual({growth:"sales-missing"});
 expect(original.reasons?.C1.value).toBe("shares-incompatible");
});

it("passes through safe split-provider diagnostics without assigning a score",async()=>{
 const denied=await enrichSnowflakeValue(evidence,async()=>annual,async symbols=>{
  const data=await noActions(symbols);
  data.C1={...data.C1,status:"unavailable",diagnostic:"denied",reason:"provider internals"};
  return data;
 });
 expect(denied.issuers.C1.value).toBeNull();
 expect(denied.reasons?.C1?.value).toBe("value-actions-denied");
 const unconfirmed=await enrichSnowflakeValue(evidence,async(_id,symbol)=>symbol==="C1"?
  {...annual,splitHints:[{date:"2026-11-19",ratio:8}]}:annual,noActions);
 expect(unconfirmed.reasons?.C1?.value).toBe("value-actions-unconfirmed");
 expect(unconfirmed.issuers.C1.value).toBeNull();
});


it("counts deadline, unavailable filings, share-basis rejections and unusable prices separately", async ()=>{
 vi.useFakeTimers();
 try {
  const trial:SnowflakeEvidence={...evidence,valueCandidates:{C1:{focal,peers:[...peers,row(5,1),row(6,60)]}}};
  const checked=enrichSnowflakeValue(trial,async(_issuer,symbol)=>{
   if(symbol==="C2")await new Promise(resolve=>setTimeout(resolve,5_500));
   if(symbol==="C3")return null;
   return annual;
  },async symbols=>{
   const actions=await noActions(symbols);
   actions.C4={...actions.C4,status:"partial"};
   return actions;
  });
  await vi.advanceTimersByTimeAsync(5_000);
  const result=await checked;
  expect(result.issuers.C1.value).toBeNull();
  expect(result.reasons?.C1?.value).toBe("value-filing-peers-insufficient");
  expect(result.valuePeerChecks?.C1).toEqual({accepted:1,deadline:1,fetchFailed:0,filing:1,basis:1,period:0,price:1,duplicate:0});
  await vi.runAllTimersAsync();
 } finally { vi.useRealTimers(); }
});

it("does not confuse a completed provider error or fiscal mismatch with a deadline", async ()=>{
 const checked=await enrichSnowflakeValue(evidence,async(_issuer,symbol)=>{
  if(symbol==="C2")throw new Error("internal provider detail");
  return symbol==="C3"?{...annual,latestEnd:"2026-01-01"}:annual;
 },noActions);
 expect(checked.issuers.C1.value).toBeNull();
 expect(checked.valuePeerChecks?.C1).toMatchObject({accepted:1,deadline:0,fetchFailed:1,filing:0,basis:0,period:1});
 expect(JSON.stringify(checked.valuePeerChecks)).not.toContain("internal provider detail");
});

it("keeps the plain loss reason when saved earnings were not positive and the latest filing has no usable EPS",async()=>{
 const losing={...evidence,reasons:{C1:{value:"positive-earnings-missing" as const}}};
 const loss=await enrichSnowflakeValue(losing,async(_cik,symbol)=>symbol==="C1"?null:annual,noActions);
 expect(loss.issuers.C1.value).toBeNull();
 expect(loss.reasons?.C1?.value).toBe("positive-earnings-missing");
 // A failed SEC read is not evidence of a loss.
 const failed=await enrichSnowflakeValue(losing,async(_cik,symbol)=>{if(symbol==="C1")throw new Error("SEC 503");return annual;},noActions);
 expect(failed.reasons?.C1?.value).toBe("value-filing-unverified");
 // A newer positive filing still scores, whatever the older saved figure said.
 const recovered=await enrichSnowflakeValue(losing,async()=>annual,noActions);
 expect(recovered.issuers.C1.value).toBe(50);
});

it("keeps every Value filing check within one split-data batch of twelve symbols",async()=>{
 const {maxValueFilingPeers}=await import("./portfolio-snowflake");
 // Two focal holdings per load, each with its peers, all checked in one corporate-actions request.
 expect(2*(1+maxValueFilingPeers)).toBeLessThanOrEqual(12);
});
