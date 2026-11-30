import { describe, expect, it } from "vitest";
import { shortlistReturns, sizeInvestmentTiles } from "./overview-layout";
import type { PerformanceEvidence } from "./types";

const sample: PerformanceEvidence = {
  symbol: "TEST", status: "ok", source: "Fixture", adjustmentMethod: "split",
  asOf: "2026-11-27", retrievedAt: "2026-11-28T00:00:00Z", reason: null, latestClose: 110,
  returns: {"1d": 10, "1w": 10, "1m": -8, "3m": 2, "6m": 0, "1y": 40},
  points: [{date:"2026-11-20",close:100},{date:"2026-11-23",close:125},{date:"2026-11-24",close:100},{date:"2026-11-25",close:105},{date:"2026-11-27",close:110}],
  longReturns: {"2y":{percent:50,from:"2024-11-27",to:"2026-11-27",retrievedAt:"2026-11-28T00:00:00Z"}},
  sma20: null, sma50: null, sma200: null, volatility: null, relativeVolume: null,
};
describe("overview price periods", () => {
  it("orders all eleven periods and uses actual closes for the added calendar windows", () => {
    const returns = shortlistReturns(sample);
    expect(returns.map(x=>x.label)).toEqual(["Last session","3D","5D","1W","1M","3M","6M","1Y","2Y","3Y","5Y"]);
    expect(returns[1].value).toBeCloseTo(10);
    expect(returns[2].value).toBeCloseTo(10);
    expect(returns[2].title).toContain("2026-11-20 to 2026-11-27");
    expect(returns[4].value).toBe(-8);
    expect(returns[6].value).toBe(0);
    expect(returns[8].value).toBe(50);
    expect(returns[9].value).toBeNull();
  });
  it("rejects invalid, missing or distant price history instead of fabricating returns", () => {
    expect(shortlistReturns({...sample,points:[{date:"2026-10-01",close:100},{date:"2026-11-27",close:110}]})[1].value).toBeNull();
    expect(shortlistReturns({...sample,points:[...sample.points].reverse()})[1].value).toBeNull();
    expect(shortlistReturns({...sample,latestClose:100})[1].value).toBeNull();
    expect(shortlistReturns({...sample,status:"unavailable"}).every(x=>x.value===null)).toBe(true);
    expect(shortlistReturns({...sample,status:"stale"})[1].title).toContain("Stale");
  });
});
describe("investment heatmap sizes", () => {
  it("gives the largest absolute gain or loss the largest tile and includes every holding", () => {
    const tiles = [{symbol:"S",change:0.9},{symbol:"M",change:15},{symbol:"L",change:-30},{symbol:"N",change:null}];
    const sized = sizeInvestmentTiles(tiles);
    expect(sized.map(x=>[x.tile.symbol,x.size])).toEqual([["L","large"],["M","medium"],["S","small"],["N","small"]]);
    expect(tiles[0].symbol).toBe("S");
  });
  it("keeps zero or unknown returns compact and allows small positive moves to be largest", () => {
    expect(sizeInvestmentTiles([{change:0},{change:null},{change:NaN}]).every(x=>x.size==="small")).toBe(true);
    expect(sizeInvestmentTiles([{change:0.1},{change:0.2}])[0].size).toBe("large");
    expect(sizeInvestmentTiles([{change:6.5},{change:2.5},{change:1.5}]).map(x=>x.size)).toEqual(["large","medium","small"]);
    expect(sizeInvestmentTiles([])).toEqual([]);
  });
});
