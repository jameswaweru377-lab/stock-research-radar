import {expect,it,vi} from "vitest";
import {enrichIssuerFacts} from "./issuer-enrichment";
import {fact,type SessionFacts} from "../../src/lib/facts";
import type {SnapshotBucket} from "./store";
it("allows bounded SEC fetch without distributed token, and skips all network work when budget is zero",async()=>{
 const now=new Date("2026-12-04T22:00:00Z"),stamp=now.toISOString();
 const rows=Array.from({length:25},(_,i)=>({symbol:"X"+i,facts:{change:fact(25-i,"percent","SIP",stamp)} as SessionFacts}));
 const files=new Map<string,{bytes:Uint8Array;etag:string;customMetadata:Record<string,string>}>();
 const head=(key:string)=>{const f=files.get(key);return f?{size:f.bytes.length,etag:f.etag,customMetadata:f.customMetadata}:null;};
 const bucket:SnapshotBucket={head:async k=>head(k),get:async(k,o)=>{const f=files.get(k);return f?{...head(k)!,arrayBuffer:async()=>Uint8Array.from(f.bytes.slice(o.range.offset,o.range.offset+o.range.length)).buffer}:null;},put:async(k,bytes,o)=>{files.set(k,{bytes,etag:String(files.size),customMetadata:o.customMetadata});return head(k);}};
 const fetcher=vi.fn<typeof fetch>(async input=>{
  const u=new URL(String(input));
  if(u.hostname==="www.sec.gov")return Response.json({fields:["cik","name","ticker","exchange"],data:rows.map((r,i)=>[i+1,r.symbol,r.symbol,"Nasdaq"])});
  if(u.hostname==="data.sec.gov")return Response.json({cik:Number(u.pathname.match(/CIK(\d+)/)?.[1]),facts:{dei:{EntityCommonStockSharesOutstanding:{units:{shares:[{end:"2026-11-30",filed:"2026-12-01",val:120000,form:"10-Q",accn:"0000000001-26-000001"}]}}}}});
  return Response.json({news:[]});
 });
 const env={SEC_USER_AGENT:"Radar qa@radar-fixture.org",ALPACA_API_KEY:"fixture",ALPACA_API_SECRET:"fixture"};
 const result=await enrichIssuerFacts(rows,"2026-12-04",env,bucket,now,fetcher,async()=>{},7);
 expect(result.requests).toBeLessThanOrEqual(7);expect(result.newsRequests).toBe(2);expect(result.secRequests).toBe(5);expect(rows[0].facts.sharesOutstanding?.value).toBe(120000);
 expect(rows[20].facts.news).toBeUndefined();
 const calls=fetcher.mock.calls.length;
 await enrichIssuerFacts(rows,"2026-12-04",env,bucket,now,fetcher,async()=>{},0);
 expect(fetcher.mock.calls.length).toBe(calls);
 await enrichIssuerFacts(rows,"2026-12-04",env,bucket,now,fetcher,async()=>{},7);
 expect(fetcher.mock.calls.slice(calls).filter(([u])=>String(u).includes("/news"))).toHaveLength(0);
});
it("adds why-it-moves filings, share-sale and loss notes, and reverse splits when the budget allows",async()=>{
 const now=new Date("2026-12-15T15:00:00Z"),stamp=now.toISOString();
 const rows=[{symbol:"ESYN",facts:{change:fact(40,"percent","SIP",stamp)} as SessionFacts}];
 const files=new Map<string,{bytes:Uint8Array;etag:string;customMetadata:Record<string,string>}>();
 const head=(key:string)=>{const f=files.get(key);return f?{size:f.bytes.length,etag:f.etag,customMetadata:f.customMetadata}:null;};
 const bucket={head:async(k:string)=>head(k),get:async(k:string,o:{range:{offset:number;length:number}})=>{const f=files.get(k);return f?{...head(k)!,arrayBuffer:async()=>Uint8Array.from(f.bytes.slice(o.range.offset,o.range.offset+o.range.length)).buffer}:null;},put:async(k:string,bytes:Uint8Array)=>{const etag="e"+files.size+Math.random();files.set(k,{bytes,etag,customMetadata:{}});return {size:bytes.length,etag,customMetadata:{}};}} as unknown as SnapshotBucket;
 const fetcher=vi.fn<typeof fetch>(async input=>{
  const u=new URL(String(input));
  if(u.hostname==="www.sec.gov")return Response.json({fields:["cik","name","ticker","exchange"],data:[[1999,"EnerSyn","ESYN","Nasdaq"]]});
  if(u.pathname.includes("/companyfacts/"))return Response.json({cik:1999,facts:{dei:{EntityCommonStockSharesOutstanding:{units:{shares:[{end:"2026-11-30",filed:"2026-12-01",val:7700000,form:"10-Q",accn:"0000001999-26-000001"}]}}},
   "us-gaap":{NetIncomeLoss:{units:{USD:[{val:-3e6,fy:2025,fp:"FY",form:"10-K",start:"2025-01-01",end:"2025-12-31",filed:"2026-03-01"}]}}}}});
  if(u.pathname.includes("/submissions/"))return Response.json({cik:"1999",filings:{recent:{form:["6-K","424B5"],filingDate:["2026-12-15","2026-12-01"],items:["",""],accessionNumber:["0000001999-26-000009","0000001999-26-000008"],primaryDocument:["a.htm","b.htm"]}}});
  if(u.hostname==="data.alpaca.markets"&&u.pathname.includes("corporate-actions"))return Response.json({corporate_actions:{reverse_splits:[{symbol:"ESYN",old_rate:5,new_rate:1,ex_date:"2026-02-24"}]}});
  return Response.json({news:[]});
 });
 const env={SEC_USER_AGENT:"Radar qa@radar-fixture.org",ALPACA_API_KEY:"fixture",ALPACA_API_SECRET:"fixture"};
 await enrichIssuerFacts(rows,"2026-12-15",env,bucket,now,fetcher,async()=>{},13);
 const risk=rows[0].facts.risk!;
 expect(risk.recent.map(r=>r.label)).toEqual(["Foreign company report"]);
 expect(risk.shareSale?.form).toBe("424B5");
 expect(risk.lossMaking).toBe(true);
 expect(risk.reverseSplit).toEqual({date:"2026-02-24",ratio:"1-for-5"});
 // Within the hour the filings are not fetched again.
 const before=fetcher.mock.calls.filter(([u])=>String(u).includes("/submissions/")).length;
 await enrichIssuerFacts(rows,"2026-12-15",env,bucket,new Date("2026-12-15T15:30:00Z"),fetcher,async()=>{},13);
 expect(fetcher.mock.calls.filter(([u])=>String(u).includes("/submissions/")).length).toBe(before);
});

