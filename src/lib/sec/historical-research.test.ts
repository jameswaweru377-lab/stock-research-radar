import { describe, expect, it } from "vitest";
import { normalizeHistoricalManifest, normalizeOlderFilings, normalizeHistoricalStatements } from "./historical-research";

const cik="0000320193";
const now=new Date("2026-11-30T20:00:00Z");
const archive={name:`CIK${cik}-submissions-001.json`,filingCount:4,filingFrom:"2015-01-01",filingTo:"2023-08-01"};
const manifest={cik:320193,filings:{files:[archive]}};
const file={...archive,path:`/submissions/${archive.name}`};
const old={
  accessionNumber:["0000320193-23-000001","0000320193-22-000001","0000320193-22-000002","0000320193-21-000003"],
  form:["10-K","10-Q","10-Q/A","4"],
  filingDate:["2023-08-01","2022-07-30","2022-08-01","2021-01-01"],
  reportDate:["2023-06-30","2022-06-30","2022-06-30",""],
  primaryDocument:["annual.htm","q.htm","q-amended.htm","xslF345X03/form.xml"],
  primaryDocDescription:["Annual report","Quarterly report","Quarterly amendment","Insider report"],
};

describe("bounded SEC historical submission archive",()=>{
  it("normalizes fixed issuer-bound archive files, preserving date ranges and explicit source",()=>{
    const result=normalizeHistoricalManifest(manifest,cik,now);
    expect(result).toMatchObject({status:"ok",cik,checkedAt:now.toISOString(),files:[file]});
    expect(result.source).toContain("SEC");
    expect(normalizeHistoricalManifest({cik:1,filings:{files:[archive]}},cik,now).status).toBe("unavailable");
    expect(normalizeHistoricalManifest(manifest,"0000000000",now).status).toBe("unavailable");
    expect(normalizeHistoricalManifest({cik,filings:{files:[]}},cik,now)).toMatchObject({status:"ok",files:[]});
  });
  it("rejects foreign CIK, traversal, invalid ranges, future and conflicting manifest names",()=>{
    const inputs=[archive,{...archive,filingCount:5},{...archive,name:"CIK0000000001-submissions-001.json"},
      {...archive,name:`../CIK${cik}-submissions-002.json`},{...archive,name:`CIK${cik}-submissions-002.json`,filingFrom:"2023-02-30"},
      {...archive,name:`CIK${cik}-submissions-003.json`,filingTo:"2027-01-01"},
      {...archive,name:`CIK${cik}-submissions-004.json`,filingFrom:"2022-01-01",filingTo:"2021-01-01"},
      {...archive,name:`CIK${cik}-submissions-005.json`}];
    expect(normalizeHistoricalManifest({cik,filings:{files:inputs}},cik,now)).toMatchObject({status:"partial",files:[expect.objectContaining({name:`CIK${cik}-submissions-005.json`})]});
  });
  it("parses selected older filing array, newest first, with separate amendments and authoritative links",()=>{
    const result=normalizeOlderFilings(old,file,cik,now);
    expect(result).toMatchObject({status:"ok",cik,checkedAt:now.toISOString(),matchedCount:3});
    expect(result.records.map(x=>x.form)).toEqual(["10-K","10-Q/A","10-Q"]);
    expect(result.records[0]).toMatchObject({accession:"0000320193-23-000001",filed:"2023-08-01",reportDate:"2023-06-30",url:"https://www.sec.gov/Archives/edgar/data/320193/000032019323000001/annual.htm"});
    // Different submitters can produce a valid accession. SEC association comes from the manifest,
    // not assuming the submitter prefix equals the issuer CIK.
    const different={...old,accessionNumber:["0001193125-23-000001",...old.accessionNumber.slice(1)]};
    expect(normalizeOlderFilings(different,file,cik,now).records[0].accession).toBe("0001193125-23-000001");
  });
  it("does not accept unverified archive path, malformed columns, out-of-bounds dates or conflicting records",()=>{
    expect(normalizeOlderFilings(old,{...file,path:"/submissions/evil.json"},cik,now).status).toBe("unavailable");
    expect(normalizeOlderFilings({...old,form:["10-K"]},file,cik,now).status).toBe("unavailable");
    const bad={...old,accessionNumber:[old.accessionNumber[0],old.accessionNumber[0],old.accessionNumber[2],old.accessionNumber[3]],
      filingDate:["2023-08-01","2022-07-30","2024-01-01","2021-01-01"],
      primaryDocument:["annual.htm","q.htm","../evil.htm","xslF345X03/form.xml"]};
    expect(normalizeOlderFilings(bad,file,cik,now)).toMatchObject({status:"partial",records:[],matchedCount:0});
  });
  it("bounds returned records and explicitly reports truncation",()=>{
    const n=100;
    const rows={form:Array(n).fill("10-K"),accessionNumber:Array.from({length:n},(_,i)=>`0000320193-23-${String(i+1).padStart(6,"0")}`),filingDate:Array(n).fill("2023-08-01"),primaryDocument:Array(n).fill("report.htm")};
    const result=normalizeOlderFilings(rows,{...file,filingCount:n},cik,now);
    expect(result.status).toBe("partial");expect(result.matchedCount).toBe(n);expect(result.records).toHaveLength(80);
  });
});

const annual=(start:string,end:string,filed:string,val:number,accn:string)=>({start,end,filed,val,accn,form:"10-K"});
describe("bounded historical SEC standard statement observations",()=>{
  it("returns dated annual and quarterly statements and preserves individual units, periods, and accession provenance",()=>{
    const older=annual("2021-12-01","2022-11-30","2023-02-01",100,"0000320193-23-000010");
    const newer=annual("2025-01-01","2025-12-31","2026-02-01",200,"0000320193-26-000011");
    const quarter={...newer,start:"2026-01-01",end:"2026-03-31",filed:"2026-04-30",val:60,form:"10-Q",accn:"0000320193-26-000012"};
    const amended={...newer,filed:"2026-03-01",val:210,form:"10-K/A",accn:"0000320193-26-000013"};
    const payload={cik:320193,entityName:"Issuer",facts:{"us-gaap":{Revenues:{units:{USD:[older,newer,quarter,amended],EUR:[{...older,val:99}]}}}}};
    const result=normalizeHistoricalStatements(payload,cik,now);
    expect(result).toMatchObject({status:"ok",cik,checkedAt:now.toISOString()});
    expect(result.records).toEqual(expect.arrayContaining([
      expect.objectContaining({metric:"revenue",unit:"USD",value:100,start:"2021-12-01",end:"2022-11-30"}),
      expect.objectContaining({metric:"revenue",unit:"USD",value:60,form:"10-Q"}),
      expect.objectContaining({metric:"revenue",value:210,form:"10-K/A",sourceUrl:"https://www.sec.gov/Archives/edgar/data/320193/000032019326000013/"}),
      expect.objectContaining({metric:"revenue",unit:"EUR",value:99}),
    ]));
    expect(result.records.some(r=>r.value===200)).toBe(false);
  });
  it("rejects malformed/wrong issuer, future/too old/unsourced data and conflicting newest values",()=>{
    const valid=annual("2025-01-01","2025-12-31","2026-02-01",100,"0000320193-26-000010");
    const old=annual("2019-01-01","2019-12-31","2020-02-01",1,"0000320193-20-000010");
    const future={...valid,filed:"2027-01-01",val:2};
    const payload={cik:320193,entityName:"Issuer",facts:{"us-gaap":{Revenues:{units:{USD:[valid,{...valid,val:101},old,future,{...valid,start:"2026-01-01",end:"2026-03-31",filed:"2026-04-30",accn:undefined,form:"10-Q"}]}}}}};
    expect(normalizeHistoricalStatements(payload,cik,now)).toMatchObject({status:"unavailable",records:[]});
    expect(normalizeHistoricalStatements({...payload,cik:1},cik,now).status).toBe("unavailable");
    expect(normalizeHistoricalStatements({...payload,facts:{"us-gaap":null}},cik,now).status).toBe("unavailable");
  });
  it("keeps more than the 20-observation recent limit across the five-year window",()=>{
    const rows=Array.from({length:24},(_,i)=>{
      const end=new Date(Date.UTC(2022+Math.floor(i/6),i%6*2+1,1));
      const filed=new Date(+end+30*86_400_000).toISOString().slice(0,10);
      return {end:end.toISOString().slice(0,10),filed,form:"10-Q",accn:`0000320193-26-${String(i+1).padStart(6,"0")}`,val:i};
    });
    const result=normalizeHistoricalStatements({cik:320193,entityName:"Issuer",facts:{"us-gaap":{Assets:{units:{USD:rows}}}}},cik,now);
    expect(result.records).toHaveLength(24);
  });
});
