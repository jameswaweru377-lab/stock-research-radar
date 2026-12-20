import {describe, expect, it} from "vitest";
import {amount, date, parseRows, putSnapshot, readHistory, toDraft, withTotals} from "./personal-holdings";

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
