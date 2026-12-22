import {describe, expect, it} from "vitest";
import {formatHoldingMoney, groupPortfolioHeatmap, portfolioHeatmapWeights} from "./portfolio-visuals";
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

describe("combined ticker tiles",()=>{
  it("combines repeated exact tickers by estimated cost without averaging account percentages",()=>{
    const slots=portfolioHeatmapWeights(parseRows("Demo A,FICT,1,12,+20\nDemo B,FICT,3,30,0\nDemo B,FICT (uncertain),1,5"));
    expect(slots).toHaveLength(2);
    expect(slots[0].row).toMatchObject({label:"FICT",valueCents:4200,appChangeBps:500});
    expect(slots[0].accounts).toEqual(["Demo A","Demo B"]);
  });
  it("does not guess a combined change when a constituent is missing its rate",()=>{
    const slots=portfolioHeatmapWeights(parseRows("Demo A,FICT,,10\nDemo B,FICT,2,20,+25"));
    expect(slots).toHaveLength(1);
    expect(slots[0].tone).toBe("unknown");
  });
});
it("keeps unavailable market-day moves blank instead of substituting saved app moves",()=>{
  const slots=portfolioHeatmapWeights(parseRows("Demo A,FICT,1,12,+20\nDemo B,FICT,2,30,0\nDemo A,OTHER,1,4,+2"),{FICT:-42});
  expect(slots[0].row).toMatchObject({label:"FICT",appChangeBps:-42});
  expect(slots[1].row.appChangeBps).toBeUndefined();
  expect(slots[1].tone).toBe("unknown");
});

it("groups consolidated holdings, includes real flats, and excludes unavailable or earlier-session returns",()=>{
 const rows=parseRows("Demo A,NVDA,1,10,0\nDemo B,NVDA,1,10,0\nDemo A,AAPL,1,10,0\nDemo A,TEST,1,10,+15\nDemo A,Unidentified company,1,5,+21");
 const {groups}=groupPortfolioHeatmap(portfolioHeatmapWeights(rows,{NVDA:200,AAPL:0}),{TEST:"tech"});
 const tech=groups.find(group=>group.kind==="tech")!;
 expect(tech.slots).toHaveLength(3);
 expect(tech.priced).toBe(2);
 expect(tech.bps).toBe(100);
 expect(tech.slots.find(slot=>slot.row.label==="TEST")?.tone).toBe("unknown");
 expect(groups.find(group=>group.kind==="rest")?.bps).toBeUndefined();
 expect(groups.flatMap(group=>group.slots).map(slot=>slot.id)).toHaveLength(4);
 expect(new Set(groups.flatMap(group=>group.slots).map(slot=>slot.id)).size).toBe(4);
 expect(groups.flatMap(group=>group.slots).every(slot=>slot.weight>=1&&slot.weight<=4)).toBe(true);
});
