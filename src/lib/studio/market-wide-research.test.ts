import { describe, expect, it } from "vitest";
import { planIssuerScreen, summarizeIssuerScreen, validateIssuerScreenRecord, type IssuerScreenRecord } from "./market-wide-research";
import type { SecListingAssociation } from "../sec/discovery-catalog";
const now=new Date("2026-11-29T15:00:00Z");
const listing=(symbol:string, id:number):SecListingAssociation=>({symbol,name:symbol,exchange:"Nasdaq",cik:String(id).padStart(10,"0")});
const catalog=[listing("A",1),listing("A.B",1),listing("MU",2),listing("SNDK",3),listing("NEW",4),listing("X.A",5)];
const rec=(id:number,symbol:string,overrides:Partial<IssuerScreenRecord>={}):IssuerScreenRecord=>({cik:String(id).padStart(10,"0"),symbol,attemptedAt:"2026-11-28T12:00:00Z",status:"verified",asOf:"2026-09-30",financialScore:90,growthScore:80,sic:"3674",revenueGrowth:12,profitGrowth:10,freeCashFlow:200,debtToAssets:15,...overrides});
describe("market-wide issuer screen",()=>{
 it("queues every distinct catalog issuer independent of prices, watchlist and share classes",()=>{
  expect(planIssuerScreen(catalog,[],now,100).map(r=>r.symbol)).toEqual(["A","MU","SNDK","NEW","X.A"]);
 });
 it("prioritizes never-screened issuers, then oldest attempts, so an unavailable issuer does not starve the queue",()=>{
  const tried=[rec(1,"A"),rec(2,"MU",{attemptedAt:"2026-11-27T12:00:00Z",status:"unavailable",financialScore:null,growthScore:null,asOf:null,sic:null,revenueGrowth:null,profitGrowth:null,freeCashFlow:null,debtToAssets:null})];
  expect(planIssuerScreen(catalog,tried,now,3).map(r=>r.symbol)).toEqual(["SNDK","NEW","X.A"]);
  expect(planIssuerScreen(catalog,tried,now,5).map(r=>r.symbol)).toEqual(["SNDK","NEW","X.A","MU","A"]);
 });
 it("counts only current catalog issuers and distinguishes incomplete, unsupported and unavailable",()=>{
  const rows=[rec(1,"A"),rec(2,"MU",{status:"incomplete",financialScore:null}),rec(9,"OUT"),rec(3,"SNDK",{status:"unsupported",financialScore:null,growthScore:null,asOf:null,sic:null,revenueGrowth:null,profitGrowth:null,freeCashFlow:null,debtToAssets:null})];
  expect(summarizeIssuerScreen(catalog,rows,now)).toMatchObject({issuers:5,attempted:3,verified:1,incomplete:1,unsupported:1,unavailable:0,pending:2});
 });
 it("rejects fabricated scores, future dates, invalid identity and malformed available records",()=>{
  expect(validateIssuerScreenRecord(rec(1,"A"),now)).not.toBeNull();
  expect(validateIssuerScreenRecord(rec(1,"A",{financialScore:101}),now)).toBeNull();
  expect(validateIssuerScreenRecord(rec(1,"A",{attemptedAt:"2027-01-01T00:00:00Z"}),now)).toBeNull();
  expect(validateIssuerScreenRecord(rec(1,"A",{cik:"bad"}),now)).toBeNull();
  expect(validateIssuerScreenRecord(rec(1,"A",{financialScore:null}),now)).toBeNull();
 });
});

it("covers a large universe over bounded non-overlapping batches before refreshing old attempts",()=>{
 const rows=Array.from({length:251},(_,i)=>listing("C"+i,i+1));
 const first=planIssuerScreen(rows,[],now,9999);
 expect(first).toHaveLength(100);
 const checked=first.map((item)=>rec(Number(item.cik),item.symbol));
 const second=planIssuerScreen(rows,checked,now);
 expect(second).toHaveLength(100);
 expect(second.every(next=>!first.some(old=>old.cik===next.cik))).toBe(true);
 const nextChecked=[...checked,...second.map(item=>rec(Number(item.cik),item.symbol))];
 const third=planIssuerScreen(rows,nextChecked,now);
 expect(third.slice(0,51).every(next=>!nextChecked.some(old=>old.cik===next.cik))).toBe(true);
});
