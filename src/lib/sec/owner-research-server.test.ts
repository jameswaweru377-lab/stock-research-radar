import {expect,it,vi} from "vitest";
import {createOwnerSecResearchLoader} from "./owner-research-server";
import type {SecCatalogResult} from "./discovery-catalog";
const now=new Date("2026-11-30T12:00:00Z"),cik="0000320193";
const association={status:"ok",catalog:{records:[{symbol:"AAPL",cik,name:"Synthetic issuer",exchange:"Nasdaq"}]}} as SecCatalogResult;
const manifest={cik:320193,tickers:["AAPL"],filings:{files:[{name:`CIK${cik}-submissions-001.json`,filingCount:3,filingFrom:"2020-01-01",filingTo:"2022-12-31"}],recent:{}}};
it("checks enablement and validated symbols before accessing the listing catalog",async()=>{
 const catalog=vi.fn(async()=>association),document=vi.fn(async()=>"{}");
 const disabled=createOwnerSecResearchLoader({enabled:()=>false,catalog,document,clock:()=>now});
 expect((await disabled("AAPL","annual")).status).toBe("disabled");
 const load=createOwnerSecResearchLoader({enabled:()=>true,catalog,document,clock:()=>now});
 expect((await load("../x","annual")).status).toBe("unavailable");
 expect((await load("AAPL","archive","https://evil.test/" )).status).toBe("unavailable");
 expect(catalog).not.toHaveBeenCalled();expect(document).not.toHaveBeenCalled();
});
it("accepts archive parts only from verified issuer submissions and coalesces identical lookups",async()=>{
 const catalog=vi.fn(async()=>association),document=vi.fn(async(url:string)=>url.endsWith(`CIK${cik}.json`)?JSON.stringify(manifest):JSON.stringify({form:[],accessionNumber:[],filingDate:[],primaryDocument:[]}));
 const load=createOwnerSecResearchLoader({enabled:()=>true,catalog,document,clock:()=>now});
 const values=await Promise.all([load("AAPL","manifest"),load("AAPL","manifest")]);
 expect(values[0]).toEqual(values[1]);expect(values[0].status).toBe("ok");expect(document).toHaveBeenCalledOnce();
 expect((await load("AAPL","archive",`CIK${cik}-submissions-099.json`)).status).toBe("unavailable");expect(document).toHaveBeenCalledOnce();
 expect((await load("AAPL","archive",`CIK${cik}-submissions-001.json`)).group).toBe("archive");expect(document).toHaveBeenCalledTimes(2);
 expect(document).toHaveBeenLastCalledWith(`https://data.sec.gov/submissions/CIK${cik}-submissions-001.json`);
});
it("rejects mismatched issuer and listing before requesting any annual report",async()=>{
 const catalog=vi.fn(async()=>association),document=vi.fn(async()=>JSON.stringify({...manifest,tickers:["OTHER"]}));
 const load=createOwnerSecResearchLoader({enabled:()=>true,catalog,document,clock:()=>now});
 expect((await load("AAPL","annual")).status).toBe("unavailable");expect(document).toHaveBeenCalledOnce();
});
it("does not claim partial evidence if all retrieved ownership documents fail validation",async()=>{
 const catalog=vi.fn(async()=>association);
 const filing={...manifest,filings:{...manifest.filings,recent:{form:["4"],accessionNumber:["0000320193-26-000001"],filingDate:["2026-11-27"],reportDate:["2026-11-25"],primaryDocument:["ownership.xml"]}}};
 const document=vi.fn(async(url:string)=>url.endsWith(".json")?JSON.stringify(filing):"<invalid/>");
 const load=createOwnerSecResearchLoader({enabled:()=>true,catalog,document,clock:()=>now});
 const value=await load("AAPL","insiders");expect(value.status).toBe("unavailable");expect(document).toHaveBeenCalledTimes(2);
});
