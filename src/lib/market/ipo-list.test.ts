import {describe,expect,it} from "vitest";
import {ipoItems} from "./ipo-list";

const row=(id:string,label:string,date:string,price:string|null,shares:number|null)=>({id,label,date,fields:[{label:"Exchange",value:"NASDAQ Global"},{label:"Status",value:"expected"},{label:"Shares offered",value:shares},{label:"Indicative offer price/range",value:price}]});
describe("ipoItems",()=>{
 it("puts upcoming first (soonest), then recent (newest), and works out size and SPAC",()=>{
  const out=ipoItems([row("a","OLD · Old Co","2026-12-10","10",1000000),row("b","LATE · Late Co","2026-12-30","12-14",2000000),row("c","SOON · Soon Acquisition Corp","2026-12-19","10",5000000),row("d","MID · Mid Co","2026-12-12",null,null)],"2026-12-18");
  expect(out.map(i=>i.symbol)).toEqual(["SOON","LATE","MID","OLD"]);
  expect(out[0]).toMatchObject({spac:true,raise:50_000_000,upcoming:true});
  expect(out[1].raise).toBe(28_000_000);
  expect(out[2]).toMatchObject({raise:null,upcoming:false,spac:false});
 });
});
