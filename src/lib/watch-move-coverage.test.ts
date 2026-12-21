import {expect,it} from "vitest";
import type {DisplayQuote} from "./market/display-quote";
import {groupWatchMoves,watchCoverageNote,watchLeaders,watchMoveWithClose,watchMoveWindow} from "./watch-move-coverage";
import {currentSessionQuote,lastCloseQuote} from "./market/session-quote";

it("never files an absent price change under gains or assumes it is flat",()=>{
 const quote=(changePercent:number|null)=>({changePercent,asOf:"2026-12-21T15:59:00Z",previousCloseAsOf:"2026-12-18T05:00:00Z",status:"current" as const,session:"regular" as const});
 const rows=[{s:"up",quote:quote(2)},{s:"down",quote:quote(-4)},{s:"flat",quote:quote(0)},{s:"invalid",quote:quote(NaN)},{s:"null",quote:quote(null)},{s:"missing"}];
 const groups=groupWatchMoves(rows,monday);
 expect(groups.gained.map(r=>r.s)).toEqual(["up"]);
 expect(groups.lost.map(r=>r.s)).toEqual(["down"]);
 expect(groups.unchanged.map(r=>r.s)).toEqual(["flat"]);
 expect(groups.unavailable.map(r=>r.s)).toEqual(["invalid","null","missing"]);
 expect(groups.gainShare).toBeCloseTo(.35);
});
it("counts actual coverage without claiming that every source was checked",()=>{
 expect(watchCoverageNote(3,5)).toBe("Price changes available for 3 of 5 saved stocks.");
 expect(watchCoverageNote(0,1)).toBe("Price changes available for 0 of 1 saved stock.");
});

const monday = new Date("2026-12-21T16:00:00Z");
const sunday = new Date("2026-12-20T16:00:00Z");
const friday = {symbol:"BBB",price:93,previousClose:100,asOf:"2026-12-18T20:59:00Z",marketEvidence:{feed:"delayed_sip",dailyBar:{asOf:"2026-12-18T05:00:00Z",close:93},previousDailyBar:{asOf:"2026-12-17T05:00:00Z",close:100}}};
const nowQuote = {symbol:"AAA",price:106,previousClose:100,asOf:"2026-12-21T15:44:00Z",previousCloseAsOf:"2026-12-18T05:00:00Z",feed:"delayed_sip"};

it("counts only current regular-session moves when a partial response retains Friday's quote",()=>{
 const rows = [
  {s:"AAA",quote:currentSessionQuote(nowQuote,"AAA",monday)??undefined},
  {s:"BBB",quote:currentSessionQuote(friday,"BBB",monday)??undefined},
  {s:"CCC"},
 ];
 const groups = groupWatchMoves(rows,monday);
 expect(groups.gained.map(row=>row.s)).toEqual(["AAA"]);
 expect(groups.lost.map(row=>row.s)).toEqual([]);
 expect(groups.unavailable.map(row=>row.s)).toEqual(["BBB","CCC"]);
});

it("keeps Friday's completed close on Sunday but excludes a last-trade fallback",()=>{
 const old = {...friday,symbol:"OLD",asOf:"2026-12-17T20:59:00Z",marketEvidence:{...friday.marketEvidence,dailyBar:{asOf:"2026-12-17T05:00:00Z",close:93},previousDailyBar:{asOf:"2026-12-16T05:00:00Z",close:100}}};
 const rows = [
  {s:"FRI",quote:lastCloseQuote(friday,currentSessionQuote(friday,"BBB",sunday),sunday)??undefined},
  {s:"OLD",quote:lastCloseQuote(old,currentSessionQuote(old,"OLD",sunday),sunday)??undefined},
  {s:"FALLBACK",quote:currentSessionQuote(friday,"BBB",sunday)??undefined},
 ];
 const groups = groupWatchMoves(rows,sunday);
 expect(groups.lost.map(row=>row.s)).toEqual(["FRI"]);
 expect(groups.unavailable.map(row=>row.s)).toEqual(["OLD","FALLBACK"]);
});

it("uses the dated catalog close only off-hours when a usable close-to-close quote is missing",()=>{
 const close:DisplayQuote={symbol:"BBB",price:93,change:-7,changePercent:-7,date:"2026-12-18",volume:500,source:"Completed SIP session" as const};
 const mondayPre=new Date("2026-12-21T13:00:00Z");
 const choose=(window:Date,overrides:Partial<typeof close>={})=>watchMoveWithClose("BBB",undefined,{...close,...overrides},watchMoveWindow(window));
 expect(choose(sunday)).toMatchObject({changePercent:-7,completedDate:"2026-12-18",status:"stale"});
 expect(choose(mondayPre)).toBeDefined();
 expect(choose(monday)).toBeUndefined();
 expect(choose(sunday,{date:"2026-12-17"})).toBeUndefined();
 expect(choose(sunday,{symbol:"OTHER"})).toBeUndefined();
 expect(choose(sunday,{changePercent:null})).toBeUndefined();
 expect(choose(sunday,{changePercent:0})?.changePercent).toBe(0);
 const primary=lastCloseQuote(friday,currentSessionQuote(friday,"BBB",sunday),sunday)??undefined;
 expect(watchMoveWithClose("BBB",primary,{...close,changePercent:-3},watchMoveWindow(sunday))).toBe(primary);
 const fallback=choose(sunday);
 expect(groupWatchMoves([{quote:fallback}],sunday).lost).toHaveLength(1);
 expect(groupWatchMoves([{quote:fallback}],monday).unavailable).toHaveLength(1);
});

// Live readings on Mon 21 Dec 2026 (IEX feed). YANT had no IEX trade today and none between 9 and 18 Dec,
// so its "previous close" was 9 Dec: the page showed +16.84% while the fund was down about 7% on the day.
const iex=(symbol:string,price:number,asOf:string,previousClose:number,previousCloseAsOf:string)=>({symbol,price,asOf,previousClose,previousCloseAsOf,feed:"iex"});
const live={
 YANT:iex("YANT",77.22,"2026-12-18T19:40:47Z",66.09,"2026-12-09T05:00:00Z"),
 RGR:iex("RGR",54.15,"2026-12-18T20:59:39Z",53.25,"2026-12-17T05:00:00Z"),
 SNDK:iex("SNDK",88.98,"2026-12-21T14:54:00Z",92.32,"2026-12-18T05:00:00Z"),
 MSFT:iex("MSFT",463.18,"2026-12-21T14:54:00Z",452.365,"2026-12-18T05:00:00Z"),
};
const at=new Date("2026-12-21T14:55:00Z");
const readings=Object.fromEntries(Object.entries(live).map(([s,q])=>[s,currentSessionQuote(q,s,at)!]));

it("leaves out a last trade from an earlier session on the Today page's gainers and losers",()=>{
 const {lost,gained,moves}=watchLeaders(Object.keys(live),readings,{},at);
 expect(gained).toEqual(["MSFT"]);
 expect(lost).toEqual(["SNDK"]);
 expect(moves.YANT).toBeUndefined();
 expect(moves.RGR).toBeUndefined();
});

it("never measures today's move against a close older than the session before",()=>{
 const tradedToday=currentSessionQuote({...live.YANT,price:75.89,asOf:"2026-12-21T14:50:00Z"},"YANT",at)!;
 expect(tradedToday.status).toBe("current");
 expect(watchLeaders(["YANT"],{YANT:tradedToday},{},at).moves.YANT).toBeUndefined();
 expect(groupWatchMoves([{quote:tradedToday}],at).unavailable).toHaveLength(1);
 const missingDate={...readings.SNDK,previousCloseAsOf:null};
 expect(watchLeaders(["SNDK"],{SNDK:missingDate},{},at).moves.SNDK).toBeUndefined();
});
