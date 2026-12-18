import {describe,expect,it} from "vitest";
import {FORWARD_SYMBOLS,launchState,type FBar} from "./forward-test";
import {signalBook,SIGNAL_GROUPS} from "./forward-signals";
const day=(i:number)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10);
const price=(i:number)=>100+Math.sin(i/6)*15;
const bar=(i:number):FBar=>{const c=price(i);return [day(i),c-.5,c+1,c-1,c];};
/** A wavy price line, so the rules fire; `extra` days happen after the test starts. */
const state=(extra:number)=>{
 const s=launchState(Object.fromEntries(FORWARD_SYMBOLS.map(x=>[x,Array.from({length:260},(_,i)=>bar(i))])),new Date());
 for(const x of FORWARD_SYMBOLS)for(let k=1;k<=extra;k++)s.bars[x].push(bar(260+k));
 return s;
};
const cells=(book:ReturnType<typeof signalBook>)=>book.groups.flatMap(g=>g.rows).flatMap(r=>Object.values(r.cells));
describe("signal strategies",()=>{
 it("has three steady and three volatile stocks, all inside the paper test",()=>{
  expect(SIGNAL_GROUPS.map(g=>g.symbols.length)).toEqual([3,3]);
  expect(SIGNAL_GROUPS.flatMap(g=>g.symbols).every(s=>FORWARD_SYMBOLS.includes(s))).toBe(true);
 });
 it("has no trades on the first day, and an order or two waiting is allowed",()=>{
  const c=cells(signalBook(state(0)));
  expect(c.every(x=>x.closed.trades===0&&x.open===null)).toBe(true);
 });
 it("closes 5-day trades, counts wins, and holds the next one open",()=>{
  const c=cells(signalBook(state(30)));
  expect(c.reduce((a,x)=>a+x.closed.trades,0)).toBeGreaterThan(0);
  expect(c.every(x=>x.closed.wins<=x.closed.trades)).toBe(true);
  expect(c.some(x=>x.open&&Number.isFinite(x.open.returnPct))).toBe(true);
 });
 it("fills a waiting order at today's open and moves with the live price", ()=>{
  const k=Array.from({length:31},(_,i)=>i).find(e=>cells(signalBook(state(e))).some(x=>x.waiting))!;
  expect(k).toBeDefined();
  const s=state(k),book=signalBook(s),row=book.groups.flatMap(g=>g.rows).find(r=>Object.values(r.cells).some(x=>x.waiting))!;
  const last=s.bars[row.symbol].at(-1)!,d=day(261+k);
  const up=signalBook(s,{[row.symbol]:[d,last[4],last[4]*1.1,last[4],last[4]*1.1]}).groups.flatMap(g=>g.rows).find(r=>r.symbol===row.symbol)!;
  const down=signalBook(s,{[row.symbol]:[d,last[4],last[4],last[4]*.9,last[4]*.9]}).groups.flatMap(g=>g.rows).find(r=>r.symbol===row.symbol)!;
  const w=Object.keys(row.cells).find(n=>row.cells[n].waiting)!;
  expect(up.cells[w].open!.direction).toBe(row.cells[w].waiting);
  expect(up.cells[w].open!.returnPct).not.toBeCloseTo(down.cells[w].open!.returnPct,1);
  expect(up.cells[w].waiting).toBeNull();
 });
});
