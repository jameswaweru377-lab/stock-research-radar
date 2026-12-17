import {describe,it,expect} from 'vitest';
import {marketSessionOpen,marketSessionState,marketSessionTradingDate} from './market-session';
describe('scheduled dashboard refresh',()=>{
 it('pauses weekends, holidays and early closes',()=>{
 for(const time of ['2026-11-29T16:00:00Z','2026-11-26T16:00:00Z','2026-11-27T18:00:00Z','2026-11-30T14:29:00Z','2026-11-30T21:00:00Z'])expect(marketSessionOpen(new Date(time))).toBe(false);
 });
 it('opens during standard and daylight saving sessions',()=>{
 for(const time of ['2026-11-30T14:30:00Z','2026-07-06T13:30:00Z','2026-11-27T17:59:00Z'])expect(marketSessionOpen(new Date(time))).toBe(true);
 });
});

describe("US extended and overnight market sessions",()=>{
 it("distinguishes pre-market, regular, after-hours and overnight",()=>{
  expect(marketSessionState(new Date("2026-12-07T14:00:00Z"))).toBe("pre-market");
  expect(marketSessionState(new Date("2026-12-07T15:00:00Z"))).toBe("regular");
  expect(marketSessionState(new Date("2026-12-07T21:00:00Z"))).toBe("after-hours");
  expect(marketSessionState(new Date("2026-12-07T01:30:00Z"))).toBe("overnight");
 });
 it("assigns overnight observations to the next trading date",()=>{
  expect(marketSessionTradingDate(new Date("2026-12-07T01:30:00Z"))).toBe("2026-12-07");
  expect(marketSessionTradingDate(new Date("2026-12-08T01:30:00Z"))).toBe("2026-12-08");
 });
 it("does not invent weekend, holiday or post-Friday overnight sessions",()=>{
  expect(marketSessionState(new Date("2026-12-05T15:00:00Z"))).toBe("closed");
  expect(marketSessionState(new Date("2026-12-06T00:30:00Z"))).toBe("closed");
  expect(marketSessionState(new Date("2026-12-12T02:00:00Z"))).toBe("closed");
  expect(marketSessionState(new Date("2026-12-25T01:30:00Z"))).toBe("closed");
 });
 it("recognizes early-close after-hours and the half-day overnight session",()=>{
  expect(marketSessionState(new Date("2026-11-27T18:00:00Z"))).toBe("after-hours");
  expect(marketSessionState(new Date("2026-11-27T02:00:00Z"))).toBe("overnight");
  expect(marketSessionState(new Date("2026-11-28T02:00:00Z"))).toBe("closed");
 });
});

describe("calendar range",()=>{
 it("reads dates after the last published year as closed, not open",()=>{
  expect(marketSessionOpen(new Date("2029-01-03T15:00:00Z"))).toBe(false);
  expect(marketSessionOpen(new Date("2028-12-27T15:00:00Z"))).toBe(true);
 });
});
