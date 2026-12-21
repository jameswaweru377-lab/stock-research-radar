import { describe, expect, it, vi } from "vitest";
import { runIssuerScreen, assessIssuerScreen, readIssuerScreen } from "./market-wide-research.server";
import type { SecListingAssociation } from "../sec/discovery-catalog";
import type { IssuerScreenRecord } from "./market-wide-research";
import type { SecResearchResult } from "../sec/service";
const now=new Date("2026-11-29T15:00:00Z");
const row=(symbol:string,id:number):SecListingAssociation=>({symbol,name:symbol,cik:String(id).padStart(10,"0"),exchange:"Nasdaq"});
const unavailable=async()=>({status:"unavailable" as const,reason:"Missing SEC data"});
describe("market-wide screening job",()=>{
 it("makes no SEC requests when the daily claim was already used or storage failed",async()=>{
  const assess=vi.fn(async r=>assessIssuerScreen(r,unavailable,()=>now));
  for(const claimed of ["already-run","unavailable"] as const){
   expect(await runIssuerScreen({catalog:[row("MU",1)],records:[],claim:async()=>claimed,assess,write:async()=>true,clock:()=>now})).toMatchObject({status:claimed});
  }
  expect(assess).not.toHaveBeenCalled();
 });
 it("persists completed real attempts without marking missing provider evidence as verified",async()=>{
  const write=vi.fn<(rows:IssuerScreenRecord[])=>Promise<boolean>>().mockResolvedValue(true);
  const result=await runIssuerScreen({catalog:[row("MU",1),row("SNDK",2)],records:[],claim:async()=>"claimed",assess:r=>assessIssuerScreen(r,unavailable,()=>now),write,clock:()=>now});
  expect(result).toMatchObject({status:"completed",planned:2,stored:2});
  expect(write.mock.calls[0][0]).toEqual([expect.objectContaining({symbol:"MU",status:"unavailable",financialScore:null}),expect.objectContaining({symbol:"SNDK",status:"unavailable"})]);
 });
 it("does not verify a mismatched SEC CIK or unconfirmed operating issuer",async()=>{
  const mismatch={status:"ok",cik:"0000000002",symbol:"MU",identity:{entityType:"operating",sic:"3674",sicDescription:"Semiconductors",listings:[{symbol:"MU",exchange:"Nasdaq"}]}} as SecResearchResult;
  expect(await assessIssuerScreen(row("MU",1),async()=>mismatch,()=>now)).toMatchObject({status:"unavailable",financialScore:null});
 });
 it("fails closed when storage is not configured, without fetching",async()=>{
  const fetcher=vi.fn();
  expect(await readIssuerScreen(null,fetcher,now)).toEqual({status:"unavailable",records:[]});
  expect(fetcher).not.toHaveBeenCalled();
 });
});

it("passes a smaller configured issuer batch to the existing fair rotation",async()=>{
 const assess=vi.fn(async r=>assessIssuerScreen(r,unavailable,()=>now));
 const result=await runIssuerScreen({catalog:[row("MU",1),row("SNDK",2)],records:[],claim:async()=>"claimed",assess,write:async()=>true,clock:()=>now,limit:1});
 expect(result.planned).toBe(1);expect(assess).toHaveBeenCalledTimes(1);
});

it("does not retrieve SEC data if the slot is paused by the resource guard",async()=>{
 const {runReservedIssuerSlot}=await import("./market-wide-research.server");
 const catalog=vi.fn(async()=>({status:"ok" as const,records:[row("MU",1)]}));
 const read=vi.fn(async()=>({status:"ok" as const,records:[]}));
 const assess=vi.fn(async r=>assessIssuerScreen(r,unavailable,()=>now));
 const write=vi.fn(async()=>true);
 const result=await runReservedIssuerSlot({status:"paused"},{catalog,read,assess,write,clock:()=>now,cpu:()=>0});
 expect(result).toMatchObject({status:"paused",planned:0,stored:0});
 expect(catalog).not.toHaveBeenCalled();expect(read).not.toHaveBeenCalled();expect(assess).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();
});
it("uses the reserved capacity and keeps completed attempts with no repeat of recent verified issuers",async()=>{
 const {runReservedIssuerSlot}=await import("./market-wide-research.server");
 const old={symbol:"MU",cik:"0000000001",attemptedAt:now.toISOString(),status:"verified",asOf:"2026-10-31",sic:"3674",financialScore:80,growthScore:75,revenueGrowth:10,profitGrowth:10,freeCashFlow:1,debtToAssets:.2} as IssuerScreenRecord;
 const write=vi.fn(async()=>true);
 const assess=vi.fn(async r=>assessIssuerScreen(r,unavailable,()=>now));
 const result=await runReservedIssuerSlot({status:"claimed",slot:now.toISOString(),limit:1,cpuBudgetMs:30000},{catalog:async()=>({status:"ok",records:[row("MU",1),row("SNDK",2),row("AAPL",3)]}),read:async()=>({status:"ok",records:[old]}),assess,write,clock:()=>now,cpu:()=>10});
 expect(result).toMatchObject({status:"completed",planned:1,stored:1});
 expect(assess).toHaveBeenCalledTimes(1);expect(assess.mock.calls[0][0].symbol).toBe("SNDK");
 expect(write).toHaveBeenCalledWith([expect.objectContaining({symbol:"SNDK"})],1,10,expect.any(Number));
});
