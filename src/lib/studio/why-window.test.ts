import {describe,it,expect} from "vitest";
import {analysisWindow,sessionCloses,exchangeTime} from "./why-window";
import {buildEvidence,refusal,type WhyBar} from "./why-moving";
const daily=(date:string,close:number):WhyBar=>({timestamp:date+"T00:00:00Z",open:close,high:close,low:close,close,volume:100});
describe("session-aware movement",()=>{
 it("uses Friday on Sunday and measures close to close, never a weekend hour",()=>{
  const now=new Date("2026-12-20T06:30:00Z"),p=analysisWindow(now)!;
  expect(p.date).toBe("2026-12-18");
  const ev=buildEvidence({symbol:"NVDA",now,bars:[],spyBars:[],window:{...p.window,...sessionCloses([daily("2026-12-17",100),daily("2026-12-18",103)],p.date)},news:[{headline:"A Friday announcement",source:"wire",publishedAt:"2026-12-18T15:00:00Z",symbols:["NVDA"]},{headline:"Weekend news",source:"wire",publishedAt:"2026-12-19T15:00:00Z",symbols:["NVDA"]}],filings:[],benchmarks:[{symbol:"QQQ",name:"Nasdaq-100 (QQQ)",bars:[],previousClose:100,closingPrice:101}]});
  expect(ev.move?.percent).toBeCloseTo(3);
  expect(refusal(ev)).toContain("Completed session 2026-12-18");
  expect(ev.items.find(x=>x.text.includes("Weekend news"))?.cause).toBe(false);
  expect(ev.items.find(x=>x.text.includes("Friday announcement"))?.cause).toBe(true);
  expect(ev.items.find(x=>x.kind==="market")?.text).toContain("+1.0%");
 });
 it("never substitutes a missing previous close",()=>expect(sessionCloses([daily("2026-12-16",100),daily("2026-12-18",103)],"2026-12-18")).toEqual({}));
 it("uses the common delayed boundary and respects DST and early closes",()=>{
  const p=analysisWindow(new Date("2026-12-18T16:00:00Z"))!;
  expect(p.window.end).toBe(Date.parse("2026-12-18T15:45:00Z"));
  expect(p.window.start).toBe(Date.parse("2026-12-18T14:45:00Z"));
  expect(exchangeTime("2026-07-02","09:30")).toBe(Date.parse("2026-07-02T13:30:00Z"));
  expect(analysisWindow(new Date("2026-11-28T10:00:00Z"))?.window.end).toBe(Date.parse("2026-11-27T18:00:00Z"));
 });
 it("falls back before delayed regular minutes are available",()=>expect(analysisWindow(new Date("2026-12-18T14:35:00Z"))?.date).toBe("2026-12-17"));
 it("does not open the AI gate when a price is missing",()=>{
  const now=new Date("2026-12-20T06:30:00Z"),p=analysisWindow(now)!;
  const ev=buildEvidence({symbol:"NVDA",now,bars:[],spyBars:[],window:p.window,news:[{headline:"Friday news",source:"wire",publishedAt:"2026-12-18T15:00:00Z",symbols:["NVDA"]}],filings:[]});
  expect(ev.hasCandidate).toBe(false);
  expect(ev.move).toBeNull();
 });
});
