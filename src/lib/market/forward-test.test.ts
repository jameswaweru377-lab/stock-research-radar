import {describe,expect,it} from "vitest";
import {appendBars,buildReport,launchState,FORWARD_SYMBOLS,type FBar} from "./forward-test";
// A calm, slowly rising price series: one bar per weekday from 2025-01-01.
function series(n:number,drift=0.001,from=0):FBar[]{
 const out:FBar[]=[];let price=100*(1+drift)**from;const d=new Date("2025-01-01T00:00:00Z");d.setUTCDate(d.getUTCDate()+from);
 while(out.length<n){
  if(d.getUTCDay()%6){const o=price,c=price*(1+drift);out.push([d.toISOString().slice(0,10),o,Math.max(o,c)*1.005,Math.min(o,c)*0.995,c]);price=c;}
  d.setUTCDate(d.getUTCDate()+1);
 }
 return out;
}
const raw=(n:number)=>Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,series(n)]));
describe("forward paper test",()=>{
 it("starts with exactly 200 warm-up days and no results yet",()=>{
  const state=launchState(raw(260),new Date("2026-12-19T07:00:00Z"));
  expect(state.bars.SPY).toHaveLength(200);
  const report=buildReport(state);
  expect(report.tested).toBe(0);
  expect(report.totals.grok.value).toBe(25*10_000);
 });
 it("adds only completed days after the last one, and twice is the same as once",()=>{
  const all=raw(262),state=launchState(Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,all[s].slice(0,230)])),new Date());
  const lastDay=all.SPY.at(-1)![0],today=new Date(Date.parse(lastDay)+86_400_000).toISOString().slice(0,10);
  const added=appendBars(state,all,lastDay);
  expect(added.SPY.at(-1)![0]<lastDay).toBe(true); // the day equal to "today" is never taken
  const again=appendBars(state,all,lastDay);
  expect(Object.keys(again)).toHaveLength(0);
  appendBars(state,all,today);
  expect(state.bars.SPY.at(-1)![0]).toBe(lastDay);
 });
 it("scores from the first forward day and counts a 25-stock portfolio", ()=>{
  const all=raw(240),state=launchState(Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,all[s].slice(0,215)])),new Date());
  appendBars(state,all,"2099-01-01");
  const report=buildReport(state);
  expect(report.tested).toBe(25);
  expect(report.days).toBe(25);
  expect(report.totals.hold.value).toBeGreaterThan(report.totals.hold.start);
  expect(report.groups.flatMap(g=>g.rows)).toHaveLength(25);
  expect(report.curve.dates.length).toBe(report.curve.grok.length);
 });
 it("pauses a stock on a possible split instead of trusting the price",()=>{
  const all=raw(230),state=launchState(Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,all[s].slice(0,215)])),new Date());
  all.NVDA=all.NVDA.map((b,i)=>i>=216?[b[0],b[1]/10,b[2]/10,b[3]/10,b[4]/10] as FBar:b);
  appendBars(state,all,"2099-01-01");
  expect(state.paused.NVDA).toContain("needs a check");
  expect(state.bars.NVDA.length).toBeLessThan(state.bars.AAPL.length);
 });
});
import {pendingOrders,withLive} from "./forward-test";
describe("live view",()=>{
 const base=()=>launchState(raw(260),new Date());
 it("lists the orders waiting for the next open, one flat pretend day ahead",()=>{
  const state=base(),{date,items}=pendingOrders(state);
  expect(date>state.startDate).toBe(true);
  // a steadily rising stock is above all three averages, so Grok buys all 3 parts on day one
  expect(items.filter(o=>o.rule==="grok"&&o.side==="buy").every(o=>o.slices===3)).toBe(true);
  expect(items.some(o=>o.symbol==="SPY"&&o.rule==="grok")).toBe(true);
 });
 it("adds today's unfinished day without touching the saved state",()=>{
  const state=base(),{date}=pendingOrders(state),last=state.bars.SPY.at(-1)!;
  const live=withLive(state,{SPY:[date,last[4],last[4]*1.02,last[4],last[4]*1.01]});
  expect(live.bars.SPY).toHaveLength(201);
  expect(state.bars.SPY).toHaveLength(200);
  expect(buildReport(live).tested).toBe(1);
  expect(withLive(state,{SPY:[state.startDate,1,1,1,1]}).bars.SPY).toHaveLength(200);
 });
});

describe("split basis and stopped tickers",()=>{
 // Fixture: flat prices, one weekday per bar.
 const days=series(330,0).map(b=>b[0]);
 const flat=(from:number,to:number,price=100):FBar[]=>days.slice(from,to).map(d=>[d,price,price,price,price]);
 const launched=()=>launchState(Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,flat(0,200)])),new Date());
 const feed=(to:number,over:Record<string,FBar[]>={})=>({...Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,flat(0,to)])),...over});
 it("books no loss on a 5-for-4 split that the feed restates",()=>{
  const state=launched();appendBars(state,feed(201),"2099-01-01");
  appendBars(state,feed(202,{AAPL:flat(0,202,80)}),"2099-01-01");
  expect(state.bars.AAPL.at(-1)).toEqual([days[201],100,100,100,100]);
  const row=buildReport(state).groups.flatMap(g=>g.rows).find(r=>r.symbol==="AAPL")!;
  expect(row.hold!.returnPct).toBeGreaterThan(-1);
  const live=withLive(state,{AAPL:[days[202],80,80,80,80]});
  expect(live.bars.AAPL.at(-1)![4]).toBe(100);
 });
 it("keeps a real large move when the overlap day is unchanged",()=>{
  const state=launched();
  appendBars(state,feed(201,{AAPL:[...flat(0,200),...flat(200,201,70)]}),"2099-01-01");
  expect(state.bars.AAPL.at(-1)![4]).toBe(70);expect(state.paused.AAPL).toBeUndefined();
 });
 it("asks for a check when the overlap day changed in a way no split explains",()=>{
  const state=launched(),odd=flat(0,201);odd[199]=[days[199],100,100,90,90];
  appendBars(state,feed(201,{AAPL:odd}),"2099-01-01");
  expect(state.paused.AAPL).toContain("needs a check");expect(state.bars.AAPL).toHaveLength(200);
 });
 it("treats a market holiday as normal and a returning bar as caught up",()=>{
  const state=launched(),holiday=(list:FBar[])=>list.filter(b=>b[0]!==days[201]);
  appendBars(state,Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,holiday(flat(0,203))])),"2099-01-01");
  expect(buildReport(state).stale).toEqual([]);
  appendBars(state,feed(206,{AAPL:holiday(flat(0,203))}),"2099-01-01");
  expect(buildReport(state).stale).toEqual(["AAPL"]);
  appendBars(state,feed(206),"2099-01-01");
  expect(buildReport(state).stale).toEqual([]);
 });
 it("marks a ticker that stops reporting, stops its orders and keeps it in the totals",()=>{
  const state=launched();
  appendBars(state,feed(260,{AAPL:flat(0,200)}),"2099-01-01");
  const report=buildReport(state),row=report.groups.flatMap(g=>g.rows).find(r=>r.symbol==="AAPL")!;
  expect(report.stale).toEqual(["AAPL"]);expect(row.stale).toContain(days[199]);
  expect(report.totals.hold.start).toBe(25*10_000);
  expect(pendingOrders(state).items.filter(o=>o.symbol==="AAPL")).toEqual([]);
  expect(withLive(state,{AAPL:[days[261],50,50,50,50]}).bars.AAPL).toHaveLength(200);
 });
});
