import {expect,it} from "vitest";
import {topMoves} from "./today-movers";
const row=(symbol:string,change:number|null,extra:Record<string,unknown>={})=>({symbol,name:symbol+" Inc",exchange:"N",marketCap:5e9,session:change===null?undefined:{date:"d",close:10,change,volume:1e6,relativeVolume:null},...extra}) as never;
it("keeps five real moves in the asked direction and skips missing ones",()=>{
 const page={rows:[row("A",null),row("B",5),row("C",-2),row("D",4),row("E",3),row("F",2),row("G",Number.NaN),row("H",1)]};
 expect(topMoves(page,true).map(r=>r.symbol)).toEqual(["B","D","E","F","H"]);
 expect(topMoves(page,false).map(r=>r.symbol)).toEqual(["C"]);
 expect(topMoves(null,true)).toEqual([]);
});
it("skips warrants, rights, geared funds, ETFs, penny, thin and small-company stocks",()=>{
 const thin={session:{date:"d",close:10,change:90,volume:1000,relativeVolume:null}},penny={session:{date:"d",close:0.5,change:90,volume:1e9,relativeVolume:null}};
 const page={rows:[row("W",50,{name:"Blue Gold Limited - Warrant"}),row("R",50,{name:"DT Cloud Star - Right"}),row("L",50,{name:"Tradr 2X Long U Daily ETF"}),row("E",50,{etf:true}),row("T",90,thin),row("P",90,penny),row("S",90,{marketCap:1e8}),row("OK",3)]};
 expect(topMoves(page,true).map(r=>r.symbol)).toEqual(["OK"]);
});
