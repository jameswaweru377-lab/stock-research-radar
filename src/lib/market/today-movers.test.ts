import {expect,it} from "vitest";
import {topMoves} from "./today-movers";
const row=(symbol:string,change:number|null)=>({symbol,name:symbol,exchange:"N",session:change===null?undefined:{date:"d",close:1,change,volume:1,relativeVolume:null}}) as never;
it("keeps five real moves in the asked direction and skips missing ones",()=>{
 const page={rows:[row("A",null),row("B",5),row("C",-2),row("D",4),row("E",3),row("F",2),row("G",Number.NaN)]};
 expect(topMoves(page,true).map(r=>r.symbol)).toEqual(["B","D","E","F"]);
 expect(topMoves(page,false).map(r=>r.symbol)).toEqual(["C"]);
 expect(topMoves(null,true)).toEqual([]);
});
