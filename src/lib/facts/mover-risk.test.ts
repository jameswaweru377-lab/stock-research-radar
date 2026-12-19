import {describe,expect,it} from "vitest";
import {filingLabel,filingNotes,jumpFadeNote,latestAnnualNetIncome,reverseSplits,riskNotes,type MoverRisk} from "./mover-risk";

const now=new Date("2026-12-15T12:00:00Z");
const subs={cik:"0001234567",filings:{recent:{
 form:["8-K","424B5","6-K","8-K","S-3","8-K","10-Q","8-K"],
 filingDate:["2026-12-15","2026-12-14","2026-12-12","2026-11-20","2026-08-01","2026-07-01","2026-12-14","2027-01-01"],
 items:["2.02,9.01","","","3.01","","3.01","","2.02"],
 accessionNumber:["0001234567-26-000010","0001234567-26-000009","0001234567-26-000008","0001234567-26-000007","0001234567-26-000006","0001234567-26-000005","0001234567-26-000004","0001234567-27-000001"],
 primaryDocument:["a.htm","b.htm","c.htm","d.htm","e.htm","f.htm","g.htm","h.htm"]}}};

describe("why a stock may be moving, and its risks",()=>{
 it("labels filings in plain words",()=>{
  expect(filingLabel("8-K",["2.02","9.01"])).toBe("Results");
  expect(filingLabel("8-K",["1.01","8.01","7.01"])).toBe("Agreement, Announcement");
  expect(filingLabel("8-K",["9.01"])).toBe("Company update");
  expect(filingLabel("424B4",[])).toBe("Share offering prospectus");
  expect(filingLabel("S-1",[])).toBe("Share sale registration");
 });
 it("finds recent filings, the latest share-sale filing (90 days) and a delisting notice (180 days)",()=>{
  const n=filingNotes(subs,"2026-12-14",now);
  expect(n.recent.map(f=>[f.date,f.form,f.label])).toEqual([["2026-12-15","8-K","Results"],["2026-12-14","424B5","Share offering prospectus"]]);
  expect(n.recent[0].url).toBe("https://www.sec.gov/Archives/edgar/data/1234567/000123456726000010/a.htm");
  expect(n.shareSale?.form).toBe("424B5");
  expect(n.delisting?.date).toBe("2026-11-20");
  // The S-3 from August is older than 90 days; the July delisting notice is superseded by November's.
  expect(filingNotes({cik:"1",filings:{recent:{form:["S-3"],filingDate:["2026-08-01"],items:[""]}}},"2026-12-14",now).shareSale).toBeNull();
  expect(filingNotes(null,"2026-12-14",now)).toEqual({recent:[],shareSale:null,delisting:null});
 });
 it("spots a new listing from a recent final IPO prospectus with no earlier reports",()=>{
  const ipo=filingNotes({cik:"7",filings:{recent:{form:["8-K","424B4","S-1/A","S-1"],filingDate:["2026-12-17","2026-12-15","2026-12-01","2026-10-01"],items:["","","",""],accessionNumber:["","","",""],primaryDocument:["","","",""]}}},"2026-12-14",now);
  expect(ipo.newListing?.date).toBe("2026-12-15");
  expect(riskNotes({checkedAt:"",source:"",recent:[],shareSale:null,delisting:null,lossMaking:null,lossYear:null,reverseSplit:null,newListing:ipo.newListing})[0]).toMatchObject({kind:"new",label:"New listing 15 Dec"});
  // A seasoned company selling more shares has filed reports before, so it is not new.
  const seasoned=filingNotes({cik:"8",filings:{recent:{form:["424B4","10-Q","10-K"],filingDate:["2026-12-10","2026-11-05","2026-02-20"],items:["","",""]}}},"2026-12-14",now);
  expect(seasoned.newListing).toBeUndefined();
 });
 it("reads the latest full-year net income, ignoring quarters",()=>{
  const cf={facts:{"us-gaap":{NetIncomeLoss:{units:{USD:[
   {val:5e6,fy:2024,fp:"FY",form:"10-K",start:"2024-01-01",end:"2024-12-31",filed:"2025-03-01"},
   {val:-2e6,fy:2025,fp:"FY",form:"10-K",start:"2025-01-01",end:"2025-12-31",filed:"2026-03-01"},
   {val:9e6,fy:2026,fp:"Q2",form:"10-Q",start:"2026-04-01",end:"2026-06-30",filed:"2026-08-01"}]}}}}};
  expect(latestAnnualNetIncome(cf)).toEqual({value:-2e6,end:"2025-12-31"});
  expect(latestAnnualNetIncome({facts:{}})).toBeNull();
 });
 it("reads reverse splits from the last year only",()=>{
  const r=reverseSplits({corporate_actions:{reverse_splits:[{symbol:"ESYN",old_rate:5,new_rate:1,ex_date:"2026-02-24"},{symbol:"OLD",old_rate:10,new_rate:1,ex_date:"2025-01-01"}]}},now);
  expect(r).toEqual({ESYN:{date:"2026-02-24",ratio:"1-for-5"}});
 });
 it("turns them into short notes, never instructions",()=>{
  const risk:MoverRisk={checkedAt:now.toISOString(),source:"SEC",recent:[],lossMaking:true,lossYear:"2025-12-31",
   shareSale:{form:"424B5",date:"2026-12-14",items:[],label:"Share offering prospectus",url:"https://www.sec.gov/x"},delisting:null,reverseSplit:{date:"2026-02-24",ratio:"1-for-5"}};
  const notes=riskNotes(risk,7_700_000,15_000_000);
  expect(notes.map(n=>n.label)).toEqual(["Loss-making","Share sale filed 14 Dec","Reverse split 24 Feb","Few shares","Tiny company"]);
  expect(notes.every(n=>!/\b(buy|sell)\b/i.test(n.label))).toBe(true);
  expect(riskNotes(null,50_000_000,2e9)).toEqual([]);
 });
 it("adds the tested 'often fades' note only to 20%+ jumps in small or thinly traded stocks",()=>{
  expect(jumpFadeNote(35,3_000_000)?.label).toBe("Jumps like this often fade");
  expect(jumpFadeNote(35,3_000_000)?.detail).toMatch(/-1\.8% the next day and -8\.7% over 20 days/);
  expect(jumpFadeNote(15,3_000_000)).toBeNull();
  expect(jumpFadeNote(35,80_000_000)).toBeNull();
  expect(jumpFadeNote(35,null,150_000_000)?.kind).toBe("fade");
  expect(jumpFadeNote(35,null,5e9)).toBeNull();
  expect(jumpFadeNote(35,null,null)).toBeNull();
 });
});

import {rowNotes,capOf,sizeWord} from "./mover-risk";
describe("rowNotes",()=>{
  it("flags a tiny company that jumped, most serious first, and has none for a big steady one",()=>{
    const small=rowNotes({price:2,volume:1_000_000,marketCap:30_000_000},35).map(n=>n.kind);
    expect(small).toContain("fade");expect(small).toContain("tiny");
    expect(rowNotes({price:150,volume:5e6,marketCap:2e12},1.2)).toEqual([]);
  });
  it("sizes from the saved cap, else shares × price",()=>{
    expect(capOf({price:2,marketCap:30e6})).toBe(30e6);expect(capOf({price:2})).toBeNull();expect(sizeWord(30e6)).toBe("tiny");
  });
});
