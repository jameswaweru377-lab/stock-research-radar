import {describe,expect,it} from "vitest";
import {activate,chooseMovers,emptyMovers,moversReport,MOVER_CAPITAL} from "./forward-movers";
import type {FBar} from "./forward-test";
const day=(i:number)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10);
const bar=(i:number):FBar=>{const c=100+Math.sin(i/6)*15;return [day(i),c-.5,c+1,c-1,c];};
const raw=(n:number)=>({AAA:Array.from({length:n},(_,i)=>bar(i)),BBB:Array.from({length:50},(_,i)=>bar(i))});
describe("daily movers",()=>{
 it("picks the two biggest moves, up or down, skipping penny stocks, odd tickers and ones already tracked",()=>{
  const state=emptyMovers();state.picks.push({symbol:"OLD",pickedOn:"2026-01-01",changePct:50});
  const rows=[{symbol:"A",price:10,percentChange:30},{symbol:"B",price:10,percentChange:-45},{symbol:"C",price:2,percentChange:200},{symbol:"OLD",price:9,percentChange:90},{symbol:"BRK.B",price:9,percentChange:80},{symbol:"AAPL",price:9,percentChange:70},{symbol:"D",price:8,percentChange:12}];
  expect(chooseMovers(rows,state,["AAPL"])).toEqual([{symbol:"B",changePct:-45},{symbol:"A",changePct:30}]);
 });
 it("starts trading only after the pick day is complete, with 200 clean days ending on it, and skips short history",()=>{
  const s=emptyMovers();
  s.picks.push({symbol:"AAA",pickedOn:day(259),changePct:30},{symbol:"BBB",pickedOn:day(259),changePct:20});
  activate(s,raw(260),day(259));
  expect(s.bars.AAA).toBeUndefined();            // same day: not complete yet
  activate(s,raw(260),day(260));
  expect(s.bars.AAA).toHaveLength(200);expect(s.bars.AAA.at(-1)![0]).toBe(day(259));
  expect(s.bars.BBB).toBeUndefined();expect(s.picks[1].skipped).toMatch(/Not enough/);
 });
 it("reports six strategies on a $1,000 budget, with orders waiting on day one and results after",()=>{
  const s=emptyMovers();s.picks.push({symbol:"AAA",pickedOn:day(259),changePct:30});
  let r=moversReport(s);expect(r.rows[0].status).toBe("waiting");
  activate(s,raw(260),day(260));
  r=moversReport(s);
  expect(r.capital).toBe(MOVER_CAPITAL);
  expect(r.rows[0]).toMatchObject({status:"running",days:0,grok:null});
  expect(Object.keys(r.rows[0].signals!)).toHaveLength(4);
  const more={AAA:[...raw(260).AAA,...[260,261,262,263,264,265].map(bar)]};
  activate(s,more,day(270));
  r=moversReport(s);
  expect(r.rows[0].days).toBe(6);
  expect(r.rows[0].grok!.value).toBeGreaterThan(900);expect(r.rows[0].grok!.value).toBeLessThan(1100);
  // a live price for the next day moves the result
  const live=moversReport(s,{AAA:[day(266),90,95,50,60]});
  expect(live.rows[0].days).toBe(7);
 });
});
