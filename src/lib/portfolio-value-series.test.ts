import {describe,expect,it} from "vitest";
import {advancePortfolioValueSeries,portfolioValueObservation,projectPortfolioValueSeries} from "./portfolio-value-series";
import type {Holding} from "./personal-holdings";

const rows:Holding[]=[
  {account:"Demo A",label:"FICT",shares:"1",valueCents:12001},
  {account:"Demo B",label:"TEST",shares:"2",valueCents:35000},
];
const a={price:10,asOf:"2026-12-21T14:30:00Z"};
const b={price:20,asOf:"2026-12-21T14:30:05Z"};
const stamp=(minute:string)=>Date.parse("2026-12-21T"+minute+":00Z");
const values=(points:Parameters<typeof projectPortfolioValueSeries>[0])=>projectPortfolioValueSeries(points).points.map(p=>p.cents);

describe("private portfolio visit chart",()=>{
 it("uses qualifying quotes, deduplicates polls of identical evidence and keeps real flat observations",()=>{
  const first=portfolioValueObservation(rows,{FICT:a,TEST:b},stamp("14:46"));
  const one=advancePortfolioValueSeries([],first);
  expect(values(one)).toEqual([5000]);
  expect(advancePortfolioValueSeries(one,portfolioValueObservation(rows,{FICT:a,TEST:b},stamp("14:47")))).toBe(one);
  const two=advancePortfolioValueSeries(one,portfolioValueObservation(rows,{FICT:{...a,asOf:"2026-12-21T14:31:00Z"},TEST:b},stamp("14:48")));
  expect(values(two)).toEqual([5000,5000]);
 });
 it("keeps a consistent one-position series as prices cover two, one, then two positions",()=>{
  const one=advancePortfolioValueSeries([],portfolioValueObservation(rows,{FICT:a,TEST:b},stamp("14:46")));
  const two=advancePortfolioValueSeries(one,portfolioValueObservation(rows,{FICT:{price:11,asOf:"2026-12-21T14:32:00Z"}},stamp("14:48")));
  const three=advancePortfolioValueSeries(two,portfolioValueObservation(rows,{
    FICT:{price:12,asOf:"2026-12-21T14:34:00Z"},
    TEST:{price:100,asOf:"2026-12-21T14:34:00Z"},
  },stamp("14:50")));
  expect(values(three)).toEqual([1000,1100,1200]);
  expect(projectPortfolioValueSeries(three).compared).toBe(1);
 });
 it("does not create a new observation from aging an unchanged quote batch",()=>{
  const marks={FICT:{...a,asOf:"2026-12-21T14:32:00Z"},TEST:b};
  const first=advancePortfolioValueSeries([],portfolioValueObservation(rows,marks,stamp("14:48")));
  const clockOnly=portfolioValueObservation(rows,marks,stamp("14:51"));
  expect(advancePortfolioValueSeries(first,clockOnly)).toBe(first);
 });
 it("restarts if the overlap is empty or below half of the best covered point",()=>{
  const first=advancePortfolioValueSeries([],portfolioValueObservation(rows,{FICT:a},stamp("14:46")));
  expect(values(advancePortfolioValueSeries(first,portfolioValueObservation(rows,{TEST:b},stamp("14:47"))))).toEqual([4000]);
  const threeRows=[...rows,{account:"Demo C",label:"EXAM",shares:"1",valueCents:9999}];
  const three=advancePortfolioValueSeries([],portfolioValueObservation(threeRows,{FICT:a,TEST:b,EXAM:a},stamp("14:46")));
  expect(values(advancePortfolioValueSeries(three,portfolioValueObservation(threeRows,{FICT:a},stamp("14:47"))))).toEqual([1000]);
 });
 it("resets for saved share changes, session boundaries and genuine quote outages",()=>{
  const first=advancePortfolioValueSeries([],portfolioValueObservation(rows,{FICT:a},stamp("14:46")));
  const changed=[rows[0],{...rows[1],shares:"3"}];
  expect(values(advancePortfolioValueSeries(first,portfolioValueObservation(changed,{FICT:a},stamp("14:47"))))).toEqual([1000]);
  const next=portfolioValueObservation(rows,{FICT:{...a,asOf:"2026-12-22T14:30:00Z"}},Date.parse("2026-12-22T14:47:00Z"));
  expect(advancePortfolioValueSeries(first,next)).toEqual([next]);
  // A quiet stock's last trade of the session still counts, however long ago it traded.
  expect(portfolioValueObservation(rows,{FICT:a},stamp("15:00"))?.values).toEqual({'["Demo A","FICT",1]':1000});
  expect(portfolioValueObservation(rows,{},stamp("14:46"))).toBeNull();
  expect(portfolioValueObservation(rows,{FICT:{...a,asOf:"2026-12-21T20:59:00Z"}},stamp("21:15"))).toBeNull();
  expect(advancePortfolioValueSeries(first,null)).toEqual([]);
 });
 it("discards observations outside the rolling window",()=>{
  const first=advancePortfolioValueSeries([],portfolioValueObservation(rows,{FICT:a},stamp("14:46")));
  const next=portfolioValueObservation(rows,{FICT:{price:12,asOf:"2026-12-21T15:01:00Z"}},stamp("15:17"));
  expect(values(advancePortfolioValueSeries(first,next))).toEqual([1200]);
 });
});
