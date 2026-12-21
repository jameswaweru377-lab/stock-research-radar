import {describe,expect,it} from "vitest";
import {advancePortfolioValueSeries,portfolioValueObservation} from "./portfolio-value-series";
import type {Holding} from "./personal-holdings";

const rows:Holding[]=[
  {account:"Demo A",label:"FICT",shares:"1",valueCents:12001},
  {account:"Demo B",label:"TEST",shares:"2",valueCents:35000},
];
const a={price:10,asOf:"2026-12-21T14:30:00Z"};
const b={price:20,asOf:"2026-12-21T14:30:05Z"};
const stamp=(minute:string)=>Date.parse("2026-12-21T"+minute+":00Z");

describe("private portfolio visit chart",()=>{
 it("uses qualifying quotes, deduplicates polls of identical evidence and keeps real flat observations",()=>{
  const first=portfolioValueObservation(rows,{FICT:a,TEST:b},stamp("14:46"));
  expect(first?.cents).toBe(5000);
  const one=advancePortfolioValueSeries([],first);
  expect(advancePortfolioValueSeries(one,portfolioValueObservation(rows,{FICT:a,TEST:b},stamp("14:47")))).toBe(one);
  const two=advancePortfolioValueSeries(one,portfolioValueObservation(rows,{FICT:{...a,asOf:"2026-12-21T14:31:00Z"},TEST:b},stamp("14:48")));
  expect(two.map(p=>p.cents)).toEqual([5000,5000]);
 });
 it("never joins different coverage cohorts, share counts or sessions",()=>{
  const first=advancePortfolioValueSeries([],portfolioValueObservation(rows,{FICT:a},stamp("14:46")));
  expect(advancePortfolioValueSeries(first,portfolioValueObservation(rows,{FICT:a,TEST:b},stamp("14:47"))).map(p=>p.cents)).toEqual([5000]);
  const changed=[{...rows[0],shares:"2"},rows[1]];
  expect(advancePortfolioValueSeries(first,portfolioValueObservation(changed,{FICT:a},stamp("14:47"))).map(p=>p.cents)).toEqual([2000]);
  const next=portfolioValueObservation(rows,{FICT:{...a,asOf:"2026-12-22T14:30:00Z"}},Date.parse("2026-12-22T14:47:00Z"));
  expect(advancePortfolioValueSeries(first,next)).toEqual([next]);
 });
 it("resets gaps and never substitutes recorded values or previous-session prices",()=>{
  const first=advancePortfolioValueSeries([],portfolioValueObservation(rows,{FICT:a},stamp("14:46")));
  expect(portfolioValueObservation(rows,{FICT:a},stamp("15:00"))).toBeNull();
  expect(portfolioValueObservation(rows,{},stamp("14:46"))).toBeNull();
  expect(advancePortfolioValueSeries(first,null)).toEqual([]);
 });
});
