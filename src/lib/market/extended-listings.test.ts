import {expect,it} from "vitest";
import {phaseWindow,finishedWindow,rankedOrders,extendedPage,thin,type ExtendedRow,type ExtendedFile} from "./extended-listings";
it("uses delayed windows, early close and next-date overnight",()=>{
 const w=(t:string)=>phaseWindow(new Date(t));
 expect(w("2026-12-07T14:45:00Z")).toMatchObject({phase:"pre-market",session:"2026-12-07",finished:true,end:Date.parse("2026-12-07T14:30:00Z")});
 expect(w("2026-11-27T18:30:00Z")).toMatchObject({phase:"after-hours",start:Date.parse("2026-11-27T18:00:00Z")});
 expect(w("2026-12-07T02:00:00Z")).toMatchObject({phase:"overnight",session:"2026-12-07"});
 expect(w("2026-12-05T12:00:00Z")).toBeNull();
});
const row=(symbol:string,change:number,dollarVolume:number,trades:number):ExtendedRow=>({symbol,name:symbol,price:10,high:11,low:9,volume:5000,dollarVolume,trades,firstBar:"2026-12-07T09:00:00Z",lastBar:"2026-12-07T09:00:00Z",regularClose:10/(1+change/100),change,gap:change});
it("ranks stored rows and applies inclusive thin thresholds, search and quick filters",()=>{
 const rows=[row("A",10,50000,20),row("B",20,49999,20),row("C",-5,100000,20),row("D",30,100000,19)];
 const f:ExtendedFile={version:1,phase:"pre-market",session:"2026-12-07",source:"fixture",asOf:rows[0].lastBar,retrievedAt:rows[0].lastBar,total:4,symbolsWithTrades:4,coverage:1,status:"ok",rows,orders:rankedOrders(rows)};
 expect(thin(rows[0])).toBe(false);
 const get=(q:string)=>extendedPage(f,new URLSearchParams(q)).rows.map(r=>r.symbol);
 expect(get("")).toEqual(["A","C"]);expect(get("thin=1")).toEqual(["D","B","A","C"]);expect(get("quick=losers")).toEqual(["C"]);expect(get("quick=active")).toEqual(["C","A"]);expect(get("q=a")).toEqual(["A"]);
});

it("finds a finished after-hours window for weekend backfill, and none while it is still running",()=>{
 expect(finishedWindow("after-hours","2026-12-04",new Date("2026-12-06T19:00:00Z"))).toEqual({phase:"after-hours",session:"2026-12-04",start:Date.parse("2026-12-04T21:00:00Z"),end:Date.parse("2026-12-05T01:00:00Z"),finished:true});
 expect(finishedWindow("after-hours","2026-11-27",new Date("2026-11-29T12:00:00Z"))).toMatchObject({start:Date.parse("2026-11-27T18:00:00Z"),end:Date.parse("2026-11-28T01:00:00Z")});
 expect(finishedWindow("after-hours","2026-12-04",new Date("2026-12-05T01:10:00Z"))).toBeNull();
 expect(finishedWindow("after-hours","2026-12-05",new Date("2026-12-06T19:00:00Z"))).toBeNull();
});

it("shows an exactly typed ticker first even when its trading was too thin for the default list",()=>{
 const rows=[row("SMXT",0,86410,40),row("TSMX",-0.2,309300,40),row("SMX",-1.1,4910,5)];
 const f:ExtendedFile={version:1,phase:"after-hours",session:"2026-12-18",source:"fixture",asOf:rows[0].lastBar,retrievedAt:rows[0].lastBar,total:3,symbolsWithTrades:3,coverage:1,status:"ok",rows,orders:rankedOrders(rows)};
 const get=(q:string)=>extendedPage(f,new URLSearchParams(q)).rows.map(r=>r.symbol);
 expect(get("q=SMX")).toEqual(["SMX","SMXT","TSMX"]);
 expect(get("q=smx&thin=1")).toEqual(["SMX","SMXT","TSMX"]);
 expect(get("q=SM")).toEqual(["SMXT","TSMX"]);
 expect(get("")).toEqual(["SMXT","TSMX"]);
});
