import {describe, expect, it} from "vitest";
import {amount, applyAppChanges, applyShareCorrections, applyTickerCorrections, date, estimateStartingCents, estimateSnapshotChange, parseRows, putSnapshot, readHistory, toDraft, withTotals} from "./personal-holdings";

describe("personal holdings", () => {
  it("preserves fractional precision and separates the same symbol across accounts", () => {
    const rows = parseRows("Alpha,DEMO,0.1234567890,4.20\nBeta,DEMO,,1.11");
    expect(rows[0].shares).toBe("0.1234567890");
    expect(rows[1].shares).toBeNull();
    expect(withTotals(rows)).toEqual({known:531, missing:0, total:531});
  });
  it("keeps unknown value separate from a reported zero", () => {
    const rows = parseRows("Alpha,Unknown label,,\nBeta,Demo,1,0");
    expect(withTotals(rows)).toEqual({known:0, missing:1, total:null});
    expect(amount("1.005")).toBeNull();
  });
  it("rejects duplicates, invalid decimals and invalid dates", () => {
    expect(() => parseRows("Alpha,DEMO,1,2\nalpha,demo,1,2")).toThrow(/Line 2/);
    expect(() => parseRows("Alpha,DEMO,1e-3,2")).toThrow(/Line 1/);
    expect(date("2027-02-29")).toBe(false);
  });
  it("does not silently overwrite a prior snapshot and keeps observations sorted", () => {
    const rows = parseRows("Alpha,DEMO,.005,4.20");
    const first = putSnapshot([], {day:"2027-01-04", rows});
    const both = putSnapshot(first, {day:"2027-01-02", rows});
    expect(both.map(v => v.day)).toEqual(["2027-01-02","2027-01-04"]);
    expect(() => putSnapshot(both,{day:"2027-01-02",rows})).toThrow(/already saved/);
    expect(readHistory(JSON.stringify(both))).toEqual(both);
  });
  it("does not carry old values forward as current marks", () => {
    const rows = parseRows("Alpha,DEMO,0.1234,40.00");
    expect(parseRows(toDraft(rows))[0]).toEqual({...rows[0],valueCents:null});
  });
  it("rejects malformed stored data instead of resetting it", () => {
    expect(() => readHistory('[{"day":"2027-01-01","rows":[{"valueCents":4.1}]}]')).toThrow();
  });
});

describe("app-reported change", () => {
  it("uses an optional broker USD value only for the cost estimate and preserves earlier snapshots", () => {
    const rows = parseRows("Demo account,FICTION-A,2,20,+25%\nDemo account,FICTION-B,3,30");
    const history = [{day:"2027-01-05",rows},{day:"2027-01-06",rows}];
    const next = applyAppChanges(history,"2027-01-06","Demo account,FICTION-A,,25.00\nDemo account,FICTION-B,+20%");
    expect(next[0]).toBe(history[0]);
    expect(next[1].rows[0]).toEqual({...rows[0],appReferenceValueCents:2500});
    expect(estimateStartingCents(next[1].rows[0])).toBe(2000);
    expect(withTotals(next[1].rows)).toEqual(withTotals(rows));
    expect(readHistory(JSON.stringify(next))).toEqual(next);
    expect(applyAppChanges(next,"2027-01-06","Demo account,FICTION-A,+25%,0")[1].rows[0].appReferenceValueCents).toBe(0);
  });
  it("rejects invalid broker values, duplicate/partial matches, and stale-date edits atomically", () => {
    const rows = parseRows("Demo account,FICTION-A,2,20\nDemo account,FICTION-B,3,30");
    const history = [{day:"2027-01-05",rows},{day:"2027-01-06",rows}];
    for (const value of ["-1","24.001","1e2","10000000000","$25"]) {
      expect(() => applyAppChanges(history,"2027-01-06","Demo account,FICTION-A,+25%,25\nDemo account,FICTION-B,+30%,"+value)).toThrow(/Line 2/);
    }
    expect(() => applyAppChanges(history,"2027-01-06","Demo account,FICTION,+25%,25")).toThrow(/No matching/);
    expect(() => applyAppChanges(history,"2027-01-06","Demo account,FICTION-A,+25%\ndemo account,fiction-a,,25")).toThrow(/Duplicate/);
    expect(() => applyAppChanges(history,"2027-01-05","Demo account,FICTION-A,+25%,25")).toThrow(/newer snapshot/i);
    expect(history[1].rows).toEqual(parseRows("Demo account,FICTION-A,2,20\nDemo account,FICTION-B,3,30"));
  });


  it("preserves older snapshots and keeps zero distinct from an unknown change", () => {
    const rows = parseRows("Alpha,DEMO,1,10\nBeta,DEMO,,8");
    const history = [{day:"2027-01-05",rows},{day:"2027-01-06",rows}];
    const next = applyAppChanges(history,"2027-01-06","Alpha,DEMO,0%\nBeta,DEMO,-4.51%");
    expect(readHistory(JSON.stringify(history))).toEqual(history);
    expect(next[0]).toBe(history[0]);
    expect(next[1].rows.map(r=>r.appChangeBps)).toEqual([0,-451]);
    expect(next[1].rows.map(r=>r.valueCents)).toEqual([1000,800]);
    expect(readHistory(JSON.stringify(next))).toEqual(next);
    expect(parseRows(toDraft(next[1].rows))[1].appChangeBps).toBeUndefined();
  });
  it("rejects unknown positions, duplicate app changes, impossible losses, and missing dates", () => {
    const history = [{day:"2027-01-05",rows:parseRows("Alpha,DEMO,1,1")}];
    expect(() => applyAppChanges(history,"2027-01-05","Beta,DEMO,2")).toThrow(/No matching holding/);
    expect(() => applyAppChanges(history,"2027-01-05","Alpha,DEMO,2\nalpha,demo,3")).toThrow(/Duplicate/);
    expect(() => applyAppChanges(history,"2027-01-05","Alpha,DEMO,-100.01")).toThrow(/Line 1/);
    expect(() => applyAppChanges(history,"2027-01-06","Alpha,DEMO,+2")).toThrow(/No saved snapshot/);
    expect(history[0].rows[0].appChangeBps).toBeUndefined();
  });
  it("allows an optional reported-change column and does not turn blanks into zero", () => {
    const rows = parseRows("Alpha,DEMO,2,20,+123.45%\nBeta,EXAMPLE,3,30,");
    expect(rows[0].appChangeBps).toBe(12345);
    expect(rows[1].appChangeBps).toBeUndefined();
  });
});

describe("estimated opening value", () => {
  it("reverses both positive and negative percentages and weights totals by estimated starting value", () => {
    const rows = parseRows("Example,FICTION-A,1,12.50,+25\nExample,FICTION-B,2,7.50,-50");
    expect(estimateStartingCents(rows[0])).toBe(1000);
    expect(estimateStartingCents(rows[1])).toBe(1500);
    expect(estimateSnapshotChange(rows)).toEqual({startingCents:2500, changeCents:-500, changeRate:-0.2});
    expect(withTotals(rows).total).toBe(2000);
  });
  it("allows a reported zero but withholds incomplete or mathematically indeterminate summaries", () => {
    const rows = parseRows("Example,FICTION-A,1,12.00,0\nExample,FICTION-B,2,0,-100\nExample,FICTION-C,3,9.00,\nExample,FICTION-D,3,,+10");
    expect(estimateStartingCents(rows[0])).toBe(1200);
    expect(estimateStartingCents(rows[1])).toBeNull();
    expect(estimateStartingCents(rows[2])).toBeNull();
    expect(estimateStartingCents(rows[3])).toBeNull();
    expect(estimateSnapshotChange(rows)).toBeNull();
    expect(estimateSnapshotChange([])).toBeNull();
  });
});

describe("saved share corrections",()=>{
  it("fills a missing quantity without changing marked value, reported change, older dates, or labels",()=>{
    const rows=parseRows("Demo,FICTION,,13.00,+4");
    const history=[{day:"2027-01-03",rows},{day:"2027-01-04",rows}];
    const after=applyShareCorrections(history,"2027-01-04","Demo,FICTION,0.0700");
    expect(after[0]).toBe(history[0]);
    expect(after[1].rows[0]).toEqual({...rows[0],shares:"0.0700"});
    expect(after[1].day).toBe("2027-01-04");
  });
  it("rejects invented or ambiguous rows and invalid decimals without a partial update",()=>{
    const rows=parseRows("Demo,FICTION,,13.00");
    const history=[{day:"2027-01-04",rows}];
    expect(()=>applyShareCorrections(history,"2027-01-04","Demo,OTHER,1")).toThrow(/No matching/);
    expect(()=>applyShareCorrections(history,"2027-01-04","Demo,FICTION,1e-4")).toThrow(/Line 1/);
    expect(()=>applyShareCorrections(history,"2027-01-04","Demo,FICTION,1\nDemo,fiction,2")).toThrow(/Duplicate/);
    expect(history[0].rows[0].shares).toBeNull();
  });
});

describe("saved ticker corrections", () => {
  const before = [
    {day:"2026-12-18",rows:parseRows("Demo A,Old label,1,2")},
    {day:"2026-12-20",rows:parseRows("Demo A,Old label,.0040200,8.25,-4.25\nDemo B,Old label,2,4\nDemo A,OTHER,1,3")}
  ];
  it("corrects only the named account and date without changing any quantity, recorded value, change or earlier history", () => {
    const out=applyTickerCorrections(before,"2026-12-20","Demo A,Old label,FICT");
    expect(out[0]).toBe(before[0]);
    expect(out[1].rows).toEqual([{...before[1].rows[0],label:"FICT"},...before[1].rows.slice(1)]);
    expect(readHistory(JSON.stringify(out))).toEqual(out);
    expect(before[1].rows[0].label).toBe("Old label");
  });
  it("rejects a duplicate ticker in the same account without losing a row", () => {
    expect(() => applyTickerCorrections(before,"2026-12-20","Demo A,Old label,OTHER")).toThrow(/duplicate holding/i);
    expect(before[1].rows).toHaveLength(3);
  });
  it("rejects an unrecognized row, non-ticker label, or two edits of the same row", () => {
    expect(() => applyTickerCorrections(before,"2026-12-20","Demo C,Old label,FICT")).toThrow(/matching holding/i);
    expect(() => applyTickerCorrections(before,"2026-12-20","Demo A,Old label,Unknown fund")).toThrow(/exact uppercase ticker/i);
    expect(() => applyTickerCorrections(before,"2026-12-20","Demo A,Old label,FICT\nDemo A,Old label,OTHER")).toThrow(/duplicate ticker correction/i);
  });
});
