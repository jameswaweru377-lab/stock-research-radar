import {describe,expect,it} from "vitest";
import {earningsSoon,moveLean,sectorEnds,worthKnowing} from "./worth-knowing";
import type {MarketMover} from "./alpaca-movers";
import {fact} from "../facts";

const at="2026-12-17T18:00:00Z";
const mover=(symbol:string,percentChange:number,extra:Partial<MarketMover>={}):MarketMover=>({symbol,name:symbol+" Inc",exchange:"NASDAQ",price:10,change:percentChange/10,percentChange,volume:1_000,turnover:10_000,splitAdjusted:true,...extra});
const news=(title:string)=>({facts:{news:{...fact(1,"stories","Test news",at),links:[{title,url:"https://example.com/a"}]}} as unknown as MarketMover["facts"]});

describe("worthKnowing",()=>{
 it("always starts with the tested warning, even with no movers",()=>{
  const items=worthKnowing({movers:[],evidence:"Tested text."});
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({kind:"tested",text:"Tested text."});
 });
 it("gives one note per stock and prefers Strong but down, then earnings, then news",()=>{
  const items=worthKnowing({evidence:"t",movers:[mover("AAA",8,news("AAA wins contract")),mover("BBB",-6,news("BBB cuts outlook")),mover("CCC",5,news("CCC news"))],
   strongDown:["BBB"],earnings:{CCC:{date:"2026-12-19",kind:"estimate"}}});
  const kinds=Object.fromEntries(items.slice(1).map(item=>[item.symbol,item.kind]));
  expect(kinds).toEqual({AAA:"news",BBB:"down",CCC:"earnings"});
  expect(items.find(item=>item.symbol==="CCC")?.text).toContain("provider estimate");
  expect(items.find(item=>item.symbol==="BBB")?.link?.href).toBe("/ranked?view=down");
 });
 it("uses the why-scan headline when the row has no news of its own",()=>{
  const [,item]=worthKnowing({evidence:"t",movers:[mover("DDD",4)],why:{DDD:{kind:"news",detail:"DDD beats estimates (Dec 17 14:00 UTC) · Provider"}}});
  expect(item.text).toBe("DDD is up 4.0%. In the news: DDD beats estimates");
 });
 it("adds a fade note only for a 20%+ jump in a thinly traded stock, and never for a fall",()=>{
  const thin={volume:{...fact(100_000,"shares","t",at)},relativeVolume:{...fact(5,"multiple","t",at)}} as unknown as MarketMover["facts"];
  const items=worthKnowing({evidence:"t",movers:[mover("UP",35,{facts:thin}),mover("SMALL",6,{facts:thin}),mover("DOWN",-35,{facts:thin})]});
  expect(items.slice(1).map(item=>item.key)).toEqual(["fade:UP"]);
 });
 it("takes turns between kinds and stops at the limit",()=>{
  const movers=Array.from({length:12},(_,i)=>mover("N"+i,20-i,news("story "+i)));
  const items=worthKnowing({evidence:"t",movers:[...movers,mover("SBD",-1)],strongDown:["SBD"],limit:4});
  expect(items).toHaveLength(5);
  expect(items.map(item=>item.kind)).toEqual(["tested","news","down","news","news"]);
 });
});

describe("moveLean",()=>{
 it("counts rises among the biggest moves",()=>{
  expect(moveLean([mover("A",9),mover("B",-8),mover("C",7),mover("D",0.1)],3)).toEqual({up:2,total:3});
  expect(moveLean([])).toBeNull();
 });
});

describe("sectorEnds",()=>{
 it("finds the best and worst known sector and skips unavailable ones",()=>{
  const ends=sectorEnds({Tech:fact(1.4,"percent","t",at),Energy:fact(-0.8,"percent","t",at),Retail:fact(null,"percent","t",at),Health:fact(0.2,"percent","t",at)});
  expect(ends?.leading).toMatchObject({sector:"Tech",change:1.4});
  expect(ends?.lagging).toMatchObject({sector:"Energy",change:-0.8});
  expect(sectorEnds({Tech:fact(1,"percent","t",at)})).toBeNull();
 });
});

describe("earningsSoon",()=>{
 it("keeps dates in the next week and lets the company's own date win",()=>{
  const now=new Date("2026-12-17T10:00:00Z");
  const soon=earningsSoon([{symbol:"A",date:"2026-12-18",kind:"estimate"},{symbol:"A",date:"2026-12-19",kind:"announced"},{symbol:"B",date:"2027-01-20",kind:"estimate"},{symbol:"C",date:"2026-12-16",kind:"estimate"}],now);
  expect(soon).toEqual({A:{date:"2026-12-19",kind:"announced"}});
 });
});
