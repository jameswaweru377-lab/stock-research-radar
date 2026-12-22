import { describe, it, expect } from "vitest";
import { mapMoves, mapLayout, sectorBody, sectorMove } from "./market-map-reading";
import { marketMapGroups, treemap, type MarketMapData } from "./market-map";
import type { SessionQuote } from "./session-quote";

const data: MarketMapData = { session:"2026-12-21", groups:marketMapGroups([
  {symbol:"AAPL",name:"Apple",marketCap:300,session:{change:1.3}},
  {symbol:"NVDA",name:"Nvidia",marketCap:200,session:{change:0.2}},
  {symbol:"JPM",name:"JPMorgan",marketCap:50,session:{change:0.6}},
]) };
const now = new Date("2026-12-22T15:05:00Z");
const trade = (changePercent: number, options: Partial<SessionQuote> = {}): SessionQuote => ({
  price:100*(1+changePercent/100), previousClose:100, changePercent, asOf:"2026-12-22T15:04:00Z",
  previousCloseAsOf:"2026-12-21T05:00:00Z", status:"current", session:"regular", feed:"iex", priceKind:"last-trade", ...options,
});

describe("market map verified live moves", () => {
  it("uses session changes, not yesterday's values, and reverses sign as quotes move", () => {
    const first = mapMoves(data,{AAPL:trade(-2),NVDA:trade(4)},now);
    expect(first.AAPL).toMatchObject({change:-2,source:"iex"});
    expect(first.NVDA.change).toBe(4);
    expect(first.JPM.change).toBeNull();
    expect(mapMoves(data,{AAPL:trade(1)},now).AAPL.change).toBe(1);
  });
  it("withholds stale quotes, an incorrect prior-session basis, and indicative prices", () => {
    expect(mapMoves(data,{AAPL:trade(5,{asOf:"2026-12-22T14:54:00Z"})},now).AAPL.change).toBeNull();
    expect(mapMoves(data,{AAPL:trade(5,{previousCloseAsOf:"2026-12-18T05:00:00Z"})},now).AAPL.change).toBeNull();
    expect(mapMoves(data,{AAPL:trade(5,{priceKind:"indicative-midpoint"})},now).AAPL.change).toBeNull();
    expect(mapMoves(data,{AAPL:trade(5,{status:"stale"})},now).AAPL.change).toBeNull();
  });
  it("labels valid delayed consolidated evidence and withholds late or premarket data", () => {
    expect(mapMoves(data,{AAPL:trade(3,{feed:"delayed_sip",asOf:"2026-12-22T14:49:00Z"})},now).AAPL.source).toBe("delayed_sip");
    expect(mapMoves(data,{AAPL:trade(3,{feed:"delayed_sip",asOf:"2026-12-22T14:45:00Z"})},now).AAPL.change).toBeNull();
    expect(mapMoves(data,{AAPL:trade(3,{asOf:"2026-12-22T14:29:00Z"})},now).AAPL.change).toBeNull();
  });
  it("keeps a dated snapshot before the open and switches to missing at the open", () => {
    expect(mapMoves(data,{},new Date("2026-12-22T14:29:00Z")).AAPL).toEqual({change:1.3,asOf:"2026-12-21",source:"completed"});
    expect(mapMoves(data,{},new Date("2026-12-22T14:30:00Z")).AAPL.change).toBeNull();
  });
  it("keeps sector membership but lets the biggest daily movers take more space", () => {
    const moves=mapMoves(data,{AAPL:trade(-1),NVDA:trade(5),JPM:trade(8)},now);
    expect(mapLayout(data,moves,"cap")[0].stocks[0].symbol).toBe("AAPL");
    const moving=mapLayout(data,moves,"move");
    expect(moving[0].kind).toBe("money");
    expect(moving[1].stocks.map(s=>s.symbol)).toEqual(["NVDA","AAPL"]);
    expect(moving[1].weights).toEqual([5,1]);
    expect(data.groups[0].stocks[0].symbol).toBe("AAPL");
  });
});

it("computes a weighted move only from valid displayed observations and discloses coverage",()=>{
 const moves=mapMoves(data,{AAPL:trade(-2)},now);
 const tech=data.groups.find(g=>g.kind==="tech")!;
 expect(sectorMove(tech.stocks,moves)).toEqual({change:-2,priced:1,total:2,capCoverage:0.6});
 expect(sectorMove(data.groups.find(g=>g.kind==="money")!.stocks,moves)).toEqual({change:null,priced:0,total:1,capCoverage:0});
 expect(sectorMove(tech.stocks,mapMoves(data,{AAPL:trade(-2),NVDA:trade(3)},now))).toEqual({change:0,priced:2,total:2,capCoverage:1});
});
it("reserves a bounded sector header, keeping all child tiles within the body",()=>{
 for(const group of [{x:50,y:5,w:300,h:400},{x:0,y:0,w:90,h:15}]){
  const body=sectorBody(group),tiles=treemap([3,2,1],body);
  expect(body.h).toBeGreaterThanOrEqual(group.h*0.72-1e-10);
  expect(tiles.reduce((sum,t)=>sum+t.w*t.h,0)).toBeCloseTo(body.w*body.h);
  for(const tile of tiles){expect(tile.x).toBeGreaterThanOrEqual(0);expect(tile.y).toBeGreaterThanOrEqual(0);expect(tile.x+tile.w).toBeLessThanOrEqual(body.w+1e-9);expect(tile.y+tile.h).toBeLessThanOrEqual(body.h+1e-9);}
 }
});
