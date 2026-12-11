import {describe,expect,it} from 'vitest';
import {gradeLunaReviews,eventDate,type DailyClose} from './luna-scorecard';

const days=['2026-11-02','2026-11-03','2026-11-04','2026-11-05','2026-11-06','2026-11-09','2026-11-10','2026-11-11','2026-11-12','2026-11-13'];
const series=(closes:number[]):DailyClose[]=>closes.map((close,i)=>({date:days[i],close}));
const flat=series(days.map(()=>100));

describe('Luna scorecard',()=>{
 it('reads the event day in New York time',()=>{
  expect(eventDate('2026-11-04T02:00:00Z')).toBe('2026-11-03');
  expect(eventDate('not a date')).toBeNull();
 });
 it('measures five sessions from the close before the event, net of SPY',()=>{
  const bars={SPY:flat,AAA:series([100,100,100,101,102,103,104,112,112,112])};
  const card=gradeLunaReviews([{key:'k1',symbols:['AAA'],publishedAt:'2026-11-04T15:00:00Z',headline:'AAA wins contract'}],bars);
  // base = 11-03 close 100, end = 5 sessions later (11-10) close 104
  expect(card.graded).toBe(1);
  expect(card.recent[0]).toMatchObject({symbol:'AAA',eventDate:'2026-11-04',excess:4,moved:false,kind:'news'});
  expect(card.movedShare).toBe(0);
 });
 it('counts a move of 5 points or more against SPY and splits by kind',()=>{
  const bars={SPY:series([100,100,100,100,100,100,100,100,100,100]),BBB:series([50,50,50,47,46,45,44,44,44,44])};
  const card=gradeLunaReviews([
   {key:'s1',symbols:['BBB'],publishedAt:'2026-11-03T14:00:00Z',source:'SEC EDGAR current report'},
   {key:'v1',symbols:['BBB'],publishedAt:'2026-11-03T14:00:00Z',kind:'verification'},
  ],bars);
  expect(card.byKind.sec).toEqual({graded:1,moved:1});
  expect(card.byKind.shortlist).toEqual({graded:1,moved:1});
  expect(card.moved).toBe(2);
  expect(card.recent[0].excess).toBe(-10);
 });
 it('leaves recent events pending and skips missing data',()=>{
  const card=gradeLunaReviews([
   {key:'p',symbols:['AAA'],publishedAt:'2026-11-11T15:00:00Z'},
   {key:'n',symbols:['ZZZ','spy-bad','SPY'],publishedAt:'2026-11-04T15:00:00Z'},
   {key:'early',symbols:['AAA'],publishedAt:'2026-10-01T15:00:00Z'},
  ],{SPY:flat,AAA:flat});
  expect(card).toMatchObject({graded:0,pending:1,noData:2,movedShare:null,medianAbsExcess:null});
 });
 it('ignores duplicate review keys and compares with ordinary weeks',()=>{
  const bars={SPY:flat,AAA:series([100,100,100,100,100,100,100,100,100,120])};
  const r={key:'d',symbols:['AAA'],publishedAt:'2026-11-03T15:00:00Z'};
  const card=gradeLunaReviews([r,r],bars);
  expect(card.reviews).toBe(1);
  expect(card.baselineWindows).toBe(5);
  expect(card.baselineShare).toBe(20);
 });
});
