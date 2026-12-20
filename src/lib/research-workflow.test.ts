import {describe,expect,it} from "vitest";
import {moverSessionLabel, rankFactorLabel, watchlistState, sessionDateLabel} from "./research-workflow";
import {parseResearchNotes, saveResearchNote, dueResearchNotes, researchNoteKey} from "./watch-research-notes";
describe("research context",()=>{
 it("uses the US session date instead of the Nairobi close date",()=>{
  expect(moverSessionLabel("last-completed","2026-12-18")).toBe("Last U.S. session · Fri, 18 Dec 2026");
  expect(moverSessionLabel("after-hours","2026-12-18")).toBe("After hours · Fri, 18 Dec 2026");
  expect(sessionDateLabel("2026-02-31")).toBeNull();
  expect(moverSessionLabel("regular",null)).toBe("Regular U.S. session · Date unavailable");
 });
 it("lists only measured factor scores and handles ties",()=>{
  expect(rankFactorLabel({profit:.96,trend:.97,value:.30},{profit:"Profit",trend:"Trend",value:"Value"})).toBe("Highest factor: Trend (97/100)");
  expect(rankFactorLabel({profit:.90,trend:.90},{profit:"Profit",trend:"Trend"})).toBe("Highest factors: Profit, Trend (90/100)");
  expect(rankFactorLabel({profit:.96,trend:1},{profit:"Profit",trend:"Trend"})).toBe("Highest factor: Trend (100/100)");
  expect(rankFactorLabel({profit:NaN,trend:1.02},{profit:"Profit",trend:"Trend"})).toBeNull();
 });
 it("does not confuse loading or failure with an empty watchlist",()=>{
  expect(watchlistState("loading",0)).toBe("Loading your watchlist…");
  expect(watchlistState("unavailable",0)).toBe("Watchlist unavailable. Try again shortly.");
  expect(watchlistState("ready",0)).toBe("Save the stocks you want to follow and they will show here.");
  expect(watchlistState("ready",17)).toBeNull();
 });
});
describe("private notes",()=>{
 it("validates input, bounds fields and separates accounts",()=>{
  expect(researchNoteKey("account-a")).not.toEqual(researchNoteKey("account-b"));
  expect(parseResearchNotes("not json")).toEqual({});
  expect(parseResearchNotes(JSON.stringify({"NVDA":{why:"A".repeat(351),reconsider:"",reviewOn:"2026-12-21"},"__proto__":{}}))).toEqual({});
  expect(saveResearchNote({},"NVDA",{why:"Results",reconsider:"",reviewOn:"2026-02-31"})).toBeNull();
  expect(saveResearchNote({},"nvda",{why:" Results ",reconsider:"Margin",reviewOn:""})?.NVDA?.why).toBe("Results");
 });
 it("shows only due reviews for still-saved symbols and handles deleting a note",()=>{
  const a=saveResearchNote({},"NVDA",{why:"Test",reconsider:"",reviewOn:"2026-12-21"})!;
  expect(dueResearchNotes(a,["NVDA"],"2026-12-20")).toEqual([]);
  expect(dueResearchNotes(a,["AMD"],"2026-12-21")).toEqual([]);
  expect(dueResearchNotes(a,["NVDA"],"2026-12-21").map(x=>x.symbol)).toEqual(["NVDA"]);
  expect(saveResearchNote(a,"NVDA",{why:" ",reconsider:"",reviewOn:""})).toEqual({});
 });
});
