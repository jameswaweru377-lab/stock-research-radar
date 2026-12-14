import {describe,expect,it} from "vitest";
import {parseCurrentFeed,priceSince,resultsAfter,sinceFlags,emptySince} from "./ewom-since";

describe("Ranked: what happened since the ranking date",()=>{
 it("measures the change and the worst day after the ranking date only",()=>{
  const bars=[{t:"2026-11-26T05:00:00Z",c:50},{t:"2026-11-27T05:00:00Z",c:100},{t:"2026-11-30T05:00:00Z",c:120},{t:"2026-12-01T05:00:00Z",c:102},{t:"2026-12-02T05:00:00Z",c:99}];
  const p=priceSince("2026-11-30",bars);
  expect(p.base).toBe(120);expect(p.baseDay).toBe("2026-11-30");expect(p.lastDay).toBe("2026-12-02");
  expect(p.change).toBeCloseTo(99/120-1,10);
  expect(p.worst).toEqual({day:"2026-12-01",change:102/120-1});
  // A ranking date with no bar (holiday): the last close before it is the base.
  expect(priceSince("2026-11-29",bars).base).toBe(100);
  // Nothing after the ranking date yet: no change, no worst day.
  expect(priceSince("2026-12-02",bars)).toMatchObject({change:null,worst:null});
  expect(priceSince("2026-11-01",bars).base).toBeNull();
 });
 it("keeps only results 8-Ks the market could react to after the ranking close",()=>{
  const subs={cik:"0000320193",filings:{recent:{
   form:["8-K","8-K","8-K","10-Q","8-K/A","8-K"],
   filingDate:["2026-12-10","2026-11-30","2026-11-30","2026-12-05","2026-12-11","2026-12-09"],
   acceptanceDateTime:["2026-12-10T16:05:00.000Z","2026-11-30T16:30:00.000Z","2026-11-30T08:00:00.000Z","2026-12-05T10:00:00.000Z","2026-12-11T07:00:00.000Z","2026-12-09T07:00:00.000Z"],
   items:["2.02,9.01","2.02","2.02","","2.02","5.02"],
   accessionNumber:["0000320193-26-000101","0000320193-26-000090","0000320193-26-000089","0000320193-26-000095","0000320193-26-000102","0000320193-26-000100"],
   primaryDocument:["aapl-20261210.htm","a.htm","b.htm","q.htm","c.htm","d.htm"]}}};
  const r=resultsAfter("2026-11-30",subs);
  expect(r.map(x=>[x.date,x.form])).toEqual([["2026-12-11","8-K/A"],["2026-12-10","8-K"],["2026-11-30","8-K"]]);
  expect(r[1].url).toBe("https://www.sec.gov/Archives/edgar/data/320193/000032019326000101/aapl-20261210.htm");
  expect(resultsAfter("2026-11-30",null)).toEqual([]);
 });
 it("reads the SEC latest-filings feed, with or without listed items",()=>{
  const xml=`<feed><entry><title>8-K - Example Corp (0000012345) (Filer)</title><summary type="html"> &lt;b&gt;Filed:&lt;/b&gt; 2026-12-14 &lt;b&gt;AccNo:&lt;/b&gt; 0000012345-26-000007 &lt;b&gt;Size:&lt;/b&gt; 300 KB&lt;br&gt;Item 2.02: Results of Operations and Financial Condition&lt;br&gt;Item 9.01: Financial Statements</summary><updated>2026-12-14T16:31:02-05:00</updated></entry>
  <entry><title>8-K - Other Inc (0000099999) (Filer)</title><summary type="html"> &lt;b&gt;Filed:&lt;/b&gt; 2026-12-14 &lt;b&gt;AccNo:&lt;/b&gt; 0000099999-26-000001</summary><updated>2026-12-14T16:00:00-05:00</updated></entry></feed>`;
  expect(parseCurrentFeed(xml)).toEqual([
   {cik:12345,accession:"0000012345-26-000007",filed:"2026-12-14",updated:"2026-12-14T16:31:02-05:00",items:["2.02","9.01"]},
   {cik:99999,accession:"0000099999-26-000001",filed:"2026-12-14",updated:"2026-12-14T16:00:00-05:00",items:null}]);
 });
 it("words the notes plainly and never as an instruction",()=>{
  const row={...emptySince(),change:-0.12,worst:{day:"2026-12-10",change:-0.15},results:[{date:"2026-12-09",accepted:"2026-12-09T16:05:00.000Z",form:"8-K",url:"https://www.sec.gov/x"}]};
  const f=sinceFlags(row);
  expect(f.map(x=>x.label)).toEqual(["Results 9 Dec","−15.0% on 10 Dec","−12.0% since rank"]);
  expect(f.every(x=>!/\b(sell|buy)\b/i.test(x.label+x.detail))).toBe(true);
  expect(sinceFlags({...emptySince(),change:-0.05,worst:{day:"2026-12-10",change:-0.04}})).toEqual([]);
 });
});
