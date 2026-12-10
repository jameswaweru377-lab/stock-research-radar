import {expect,it} from "vitest";
import {earningsDates,estimateNextEarnings,earningsLabel} from "./earnings-estimate";
const subs=(rows:[string,string,string?][])=>({filings:{recent:{form:rows.map(r=>r[0]),filingDate:rows.map(r=>r[1]),items:rows.map(r=>r[2]??"")}}});
const now=new Date("2026-12-10T12:00:00Z");
it("uses 8-K item 2.02 releases, newest first, and collapses repeats",()=>{
 const s=subs([["8-K","2026-10-30","2.02,9.01"],["8-K","2026-11-02","7.01"],["10-Q","2026-11-04"],["8-K","2026-07-31","2.02"],["8-K","2026-08-01","2.02"],["8-K","2026-05-01","2.02,9.01"],["8-K","2026-01-30","2.02"]]);
 expect(earningsDates(s)).toEqual({dates:["2026-10-30","2026-08-01","2026-05-01","2026-01-30"],basis:"8-K item 2.02"});
 expect(estimateNextEarnings(s,now)).toMatchObject({last:"2026-10-30",next:"2027-01-29",basis:"8-K item 2.02"});
});
it("falls back to 10-Q/10-K filing dates and to a 91-day gap",()=>{
 expect(estimateNextEarnings(subs([["10-Q","2026-11-05"]]),now)).toMatchObject({last:"2026-11-05",next:"2027-02-04",basis:"10-Q/10-K filings"});
});
it("says nothing when the estimate is long overdue or there is no history",()=>{
 expect(estimateNextEarnings(subs([["8-K","2026-06-01","2.02"]]),now).next).toBeNull();
 expect(estimateNextEarnings({},now)).toMatchObject({last:null,next:null,basis:null,industry:null});
 expect(estimateNextEarnings({sicDescription:"Pharmaceutical Preparations",...subs([["10-Q","2026-11-05"]])},now).industry).toBe("Pharmaceutical Preparations");
});
it("labels near dates plainly",()=>{
 expect(earningsLabel({next:"2026-12-14"},now)).toEqual({text:"~14 Dec · in 4 days",soon:true});
 expect(earningsLabel({next:"2027-01-29"},now)).toEqual({text:"~29 Jan",soon:false});
 expect(earningsLabel({next:"2026-12-05"},now)).toEqual({text:"Due now (~5 Dec)",soon:true});
 expect(earningsLabel(null,now).text).toBe("—");
});
