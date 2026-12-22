import {describe,expect,it,vi} from "vitest";
import {savedAnnualResult,savedResultKey,type SavedResultBucket} from "./saved-annual-results";
import {isAnnualFilingEvidence,isAnnualFilingValue,type AnnualFilingValue} from "./annual-growth";

vi.mock("@opennextjs/cloudflare",()=>({getCloudflareContext:()=>{throw new Error("no context");}}));

const cik="0002023554",symbol="SNDK",day="2026-12-18";
const filing:AnnualFilingValue={eps:73.76,latestEnd:"2026-07-03",filed:"2026-08-17",splitHints:[],
 sourceUrl:"https://www.sec.gov/Archives/edgar/data/2023554/000162828026057406/sndk-20260703.htm"};

function memoryBucket(initial:Record<string,string>={}){
 const objects=new Map(Object.entries(initial));
 const bucket:SavedResultBucket={
  get:vi.fn(async(key:string)=>objects.has(key)?{text:async()=>objects.get(key)!}:null),
  put:vi.fn(async(key:string,value:string)=>{objects.set(key,value);}),
 };
 return {bucket,objects};
}
const saved=(result:unknown,overrides:Record<string,unknown>={})=>JSON.stringify({day,cik,symbol,result,savedAt:"2026-12-21T12:00:00Z",...overrides});
const key=savedResultKey("value",cik,symbol)!;

describe("savedAnnualResult",()=>{
 it("computes, returns and saves a verified result in the background",async()=>{
  const {bucket,objects}=memoryBucket();
  const background=vi.fn();
  const compute=vi.fn(async()=>filing);
  await expect(savedAnnualResult("value",cik,symbol,day,compute,isAnnualFilingValue,{bucket,background})).resolves.toEqual(filing);
  expect(compute).toHaveBeenCalledOnce();
  expect(background).toHaveBeenCalledOnce();
  expect(JSON.parse(objects.get(key)!)).toMatchObject({day,cik,symbol,result:filing});
 });

 it("uses the saved result for the same day without another SEC read",async()=>{
  const {bucket}=memoryBucket({[key]:saved(filing)});
  const compute=vi.fn(async()=>null);
  await expect(savedAnnualResult("value",cik,symbol,day,compute,isAnnualFilingValue,{bucket})).resolves.toEqual(filing);
  expect(compute).not.toHaveBeenCalled();
 });

 it("keeps a saved negative answer (for example non-positive earnings) as unavailable, not as zero",async()=>{
  const {bucket}=memoryBucket({[key]:saved(null)});
  const compute=vi.fn(async()=>filing);
  await expect(savedAnnualResult("value",cik,symbol,day,compute,isAnnualFilingValue,{bucket})).resolves.toBeNull();
  expect(compute).not.toHaveBeenCalled();
 });

 it.each([
  ["an older day",saved(filing,{day:"2026-12-17"})],
  ["another issuer",saved(filing,{cik:"0000106040"})],
  ["another symbol",saved(filing,{symbol:"WDC"})],
  ["a changed shape",saved({...filing,eps:-1})],
  ["a non-SEC source",saved({...filing,sourceUrl:"https://example.com/x"})],
  ["unreadable text","{not json"],
 ])("ignores %s and reads SEC again",async(_,text)=>{
  const {bucket}=memoryBucket({[key]:text});
  const compute=vi.fn(async()=>filing);
  await expect(savedAnnualResult("value",cik,symbol,day,compute,isAnnualFilingValue,{bucket})).resolves.toEqual(filing);
  expect(compute).toHaveBeenCalledOnce();
 });

 it("keeps a lookup that finishes after the caller stopped waiting",async()=>{
  const {bucket,objects}=memoryBucket();
  let finish!:(value:AnnualFilingValue)=>void;
  const pending:Promise<unknown>[]=[];
  const call=savedAnnualResult("value",cik,symbol,day,()=>new Promise<AnnualFilingValue>(resolve=>{finish=resolve;}),isAnnualFilingValue,{bucket,background:w=>pending.push(w)});
  // The bounded Snowflake batch would give up here; the background save keeps going.
  await Promise.resolve();await Promise.resolve();
  finish(filing);
  await Promise.all(pending);
  await call;
  expect(JSON.parse(objects.get(key)!).result).toEqual(filing);
 });

 it("saves nothing when SEC was not read, and does not hide an SEC failure",async()=>{
  const {bucket}=memoryBucket();
  await expect(savedAnnualResult("value",cik,symbol,day,async()=>undefined,isAnnualFilingValue,{bucket})).resolves.toBeNull();
  await expect(savedAnnualResult("value",cik,symbol,day,async()=>{throw new Error("SEC request failed (503)");},isAnnualFilingValue,{bucket})).rejects.toThrow("503");
  expect(bucket.put).not.toHaveBeenCalled();
 });

 it("still works without a bucket and survives a failing save",async()=>{
  await expect(savedAnnualResult("value",cik,symbol,day,async()=>filing,isAnnualFilingValue,{})).resolves.toEqual(filing);
  const bucket:SavedResultBucket={get:async()=>{throw new Error("R2 down");},put:async()=>{throw new Error("R2 down");}};
  await expect(savedAnnualResult("value",cik,symbol,day,async()=>filing,isAnnualFilingValue,{bucket})).resolves.toEqual(filing);
 });

 it("refuses keys built from unexpected identifiers",()=>{
  expect(savedResultKey("value","../../x",symbol)).toBeNull();
  expect(savedResultKey("value","0000000000",symbol)).toBeNull();
  expect(savedResultKey("filing",cik,"sndk/../x")).toBeNull();
  expect(key).toBe("research/sec-annual-results/v5/value/0002023554-SNDK.json");
 });

 it("validates saved growth, profitability and health evidence",()=>{
  const sourceUrl=filing.sourceUrl;
  expect(isAnnualFilingEvidence({growth:null,profitability:null,health:null})).toBe(true);
  expect(isAnnualFilingEvidence({growth:{changePercent:12,years:1,latestEnd:"2026-07-03",priorEnd:"2025-06-27",filed:"2026-08-17",sourceUrl,longYear:true},
   profitability:{netMargin:20,fcfMargin:15,latestEnd:"2026-07-03",filed:"2026-08-17",sourceUrl,longYear:true,capexBasis:"property-and-equipment"},
   health:{liabilitiesToAssets:.75,currentRatio:.8,balanceDate:"2026-07-03",filed:"2026-08-17",sourceUrl}})).toBe(true);
  // Saved before the health measure existed: read SEC again rather than guess.
  expect(isAnnualFilingEvidence({growth:null,profitability:null})).toBe(false);
  expect(isAnnualFilingEvidence({growth:{changePercent:"12"},profitability:null,health:null})).toBe(false);
  expect(isAnnualFilingEvidence({growth:null,profitability:{netMargin:20,fcfMargin:15,latestEnd:"2026-07-03",filed:"2026-08-17",sourceUrl,longYear:true,capexBasis:"guess"},health:null})).toBe(false);
  expect(isAnnualFilingEvidence({growth:null,profitability:null,health:{liabilitiesToAssets:-1,currentRatio:.8,balanceDate:"2026-07-03",filed:"2026-08-17",sourceUrl}})).toBe(false);
 });
});
