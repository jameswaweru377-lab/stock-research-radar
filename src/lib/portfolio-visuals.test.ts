import {describe, expect, it} from "vitest";
import {formatHoldingMoney, portfolioHeatmapWeights} from "./portfolio-visuals";
import {parseRows} from "./personal-holdings";

describe("portfolio visuals", () => {
  it("converts display amounts without changing stored USD and fails closed if KES is unavailable", () => {
    const rows = parseRows("Demo,FICTION,1,10.50");
    expect(formatHoldingMoney(rows[0].valueCents!,"USD",null)).toBe("$10.50");
    expect(formatHoldingMoney(rows[0].valueCents!,"KES",130)).toMatch(/1,365/);
    expect(formatHoldingMoney(-50,"KES",null,true)).toBe("KES unavailable");
    expect(formatHoldingMoney(50,"USD",null,true)).toBe("+$0.50");
    expect(rows[0].valueCents).toBe(1050);
  });

  it("gives the largest absolute move the largest tile, with signs and unknowns intact", () => {
    const r = parseRows("Demo,GAIN,1,100,+10\nDemo,LOSS,1,1,-48\nDemo,UNKNOWN,1,99,\nDemo,FLAT,1,2,0");
    const items = portfolioHeatmapWeights(r);
    expect(items.map(x => x.row.label)).toEqual(["LOSS","GAIN","FLAT","UNKNOWN"]);
    expect(items[0].weight / items[1].weight).toBe(4.8);
    expect(items.map(x => x.tone)).toEqual(["down","up","flat","unknown"]);
    expect(items.every(x=>x.weight>0)).toBe(true);
  });
});
