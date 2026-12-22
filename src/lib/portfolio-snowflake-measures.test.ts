import {describe,expect,it} from "vitest";
import {lowScoreHoldings,lowScoreReason,snowflakeMeaning,applyValueAlternatives,averageSalesGrowth,cashToDebtScore,healthScore,reportedDebt,issuerSnowflake,relativeMultipleScore,type SnowflakeEvidence,type SnowflakeFacts} from "./portfolio-snowflake";

const base:SnowflakeFacts={annual:true,balance:true,pe:null,peerPes:[],revenueGrowth:null,netMargin:30,fcfMargin:null,liabilitiesToAssets:null,currentRatio:null,sic:"6021"};
it("scores banks and other financial filers on net margin alone, and others on both margins",()=>{
 expect(issuerSnowflake(base).profitability).toBe(100);
 expect(issuerSnowflake({...base,netMargin:-10}).profitability).toBe(30);
 expect(issuerSnowflake({...base,sic:"3674"}).profitability).toBeNull();
 expect(issuerSnowflake({...base,sic:"3674",fcfMargin:10}).profitability).toBe(85);
 expect(issuerSnowflake({...base,annual:false}).profitability).toBeNull();
 // Financial health stays withheld for financial filers.
 expect(issuerSnowflake({...base,liabilitiesToAssets:.9,currentRatio:1}).health).toBeNull();
});

it("ranks a positive multiple against at least five peers by default, below one included",()=>{
 expect(relativeMultipleScore(.5,[.4,1,2,3,4])).toBe(80);
 expect(relativeMultipleScore(2,[2,2,4,4,4])).toBe(100*(0.5+0.5+3)/5);
 expect(relativeMultipleScore(2,[1,3,4,5])).toBeNull();
 expect(relativeMultipleScore(2,[1,3,4],3)).toBe(100*2/3);
 expect(relativeMultipleScore(0,[1,2,3,4,5])).toBeNull();
 expect(relativeMultipleScore(-1,[1,2,3,4,5])).toBeNull();
});
it("adds cash against debt to Health only when debt is reported",()=>{
 expect(reportedDebt({longTermDebt:100,shortTermBorrowings:20})).toBe(120);
 expect(reportedDebt({longTermDebtNoncurrent:80,longTermDebtCurrent:20})).toBe(100);
 expect(reportedDebt({longTermDebtNoncurrent:80})).toBeNull();
 expect(reportedDebt({shortTermBorrowings:20})).toBeNull();
 expect(cashToDebtScore(50,100)).toBe(50);
 expect(cashToDebtScore(300,100)).toBe(100);
 expect(cashToDebtScore(10,0)).toBe(100);
 expect(cashToDebtScore(null,100)).toBeNull();
 expect(healthScore(.4,2)).toBe(75);
 expect(healthScore(.4,2,null)).toBe(75);
 expect(healthScore(.4,2,30)).toBe(60);
});

const evidence=(reason:string|undefined,value:number|null=null):SnowflakeEvidence=>({session:"2026-12-18",generatedAt:"",source:"fixture",fiscalYear:"CY2025",balanceSheet:"CY2025Q4I",fundamentalsFetchedAt:null,
 issuers:{LOSS:{issuer:"0000000001",value,growth:40,profitability:20,health:50}},
 reasons:reason?{LOSS:{value:reason as never,growth:"sales-missing"}}:{},
 valueAlternatives:{LOSS:{basis:"sales",score:62.5,peers:5}}});
it("uses price to sales only when every P/E route ended on a confirmed loss",()=>{
 const scored=applyValueAlternatives(evidence("positive-earnings-missing"));
 expect(scored.issuers.LOSS.value).toBe(62.5);
 expect(scored.valueBasis).toEqual({LOSS:"sales"});
 expect(scored.reasons).toEqual({LOSS:{growth:"sales-missing"}});
 expect("valueAlternatives" in scored).toBe(false);
 // An unverified filing, a missing close or an existing P/E score is never replaced.
 for(const reason of ["value-filing-unverified","close-missing","shares-incompatible"]){
  const kept=applyValueAlternatives(evidence(reason));
  expect(kept.issuers.LOSS.value).toBeNull();
  expect(kept.valueBasis).toBeUndefined();
 }
 expect(applyValueAlternatives(evidence(undefined,70)).issuers.LOSS.value).toBe(70);
 const thin={...evidence("positive-earnings-missing"),valueAlternatives:{LOSS:{basis:"book" as const,score:50,peers:2}}};
 expect(applyValueAlternatives(thin).issuers.LOSS.value).toBeNull();
});

describe("average sales growth", () => {
  it("compounds over the longest span up to three years with positive starting sales", () => {
    expect(averageSalesGrowth([133.1, 121, 110, 100])).toMatchObject({ years: 3 });
    expect(averageSalesGrowth([133.1, 121, 110, 100])!.percent).toBeCloseTo(10, 6);
    expect(averageSalesGrowth([120, 100, null, null])).toMatchObject({ years: 1 });
    expect(averageSalesGrowth([121, 110, 100, 0])!.years).toBe(2);
    expect(averageSalesGrowth([null, 100, 90, 80])).toBeNull();
    expect(averageSalesGrowth([100, null, null, null])).toBeNull();
  });
});

describe("plain-language meaning", () => {
  it("describes the average, names the extremes among sizable positions, and states what is not covered", () => {
    const reading = { score: 50, coverage: .727, holdings: [
      { label: "NVDA", weight: .2, score: 85 }, { label: "PLTR", weight: .1, score: 10 }, { label: "TINY", weight: .01, score: 100 } ] };
    expect(snowflakeMeaning("value", reading)).toEqual([
      "Your companies are priced about in line with similar companies on average (50/100).",
      "Best value: NVDA (85). Priciest: PLTR (10).",
      "27% of your value isn’t in this score, because those companies couldn’t be scored on it (see Holdings & evidence for why).",
    ]);
    expect(snowflakeMeaning("health", { ...reading, score: 30, coverage: 1 })[0])
      .toBe("Your companies’ balance sheets are stretched, with high debts next to assets or cash on average (30/100).");
    expect(snowflakeMeaning("growth", { score: null, coverage: .4, holdings: [] })).toEqual([]);
  });
  it("turns diversification into the largest position and an equal-holdings count", () => {
    expect(snowflakeMeaning("diversification", { score: 75, coverage: 1, holdings: [{ label: "SNDK", weight: .17, score: 17 }] }))
      .toEqual(["Your largest company, SNDK, is 17% of your value. Your money is spread about as much as 4 equal holdings would be."]);
  });
});

describe("low-score explanations", () => {
  it("explains a collapse in sales and losses from the real figures", () => {
    expect(lowScoreReason("growth", 0, { growth: { percent: -34.8, years: 3, from: 9.121e9, to: 2.525e9 } }, "the 12 months to 2026-09-30"))
      .toBe("Sales were $2.5 billion in the 12 months to 2026-09-30, down from $9.1 billion 3 years earlier: a fall of about 35% a year. A fall of 25% a year or more scores 0.");
    expect(lowScoreReason("profitability", 0, { profitability: { netMargin: -110.4, fcfMargin: -78 } }, "the 12 months to 2026-09-30"))
      .toBe("In the 12 months to 2026-09-30 it lost money: the loss was 110% of sales, and free cash flow was −78% of sales. Margins of −25% or worse score 0.");
    expect(lowScoreReason("value", 19, { value: { basis: "sales", moreExpensiveThan: 13, peers: 16 } }, null))
      .toBe("On price to sales, it costs more than 13 of the 16 similar companies it’s compared with.");
    expect(lowScoreReason("health", 28, { health: { liabilitiesToAssets: .9, currentRatio: .8, cashDebt: 20 } }, null))
      .toBe("Its liabilities are 90% of its assets, and its current assets cover its short-term bills 0.8 times, while its cash covers 20% of its borrowings. Liabilities at 80% of assets or more score 0 on that part.");
    expect(lowScoreReason("growth", 10, undefined, null)).toBeNull();
  });
  it("lists only holdings with a measure under 35, largest first, with the period each used", () => {
    const evidence = { session: "2026-12-18", generatedAt: "", source: "fixture", fiscalYear: "CY2025", balanceSheet: "CY2025Q4I", fundamentalsFetchedAt: null, issuers: {},
      scoreInputs: { MRNA: { growth: { percent: -34.8, years: 3, from: 9e9, to: 2.5e9, end: "2026-09-30" } } },
      twelveMonths: { MRNA: { end: "2026-09-30", axes: ["growth" as const], sourceUrl: "https://www.sec.gov/x" } } } satisfies SnowflakeEvidence;
    const axis = (holdings: { label: string; weight: number; score: number }[]) => ({ score: 50, coverage: 1, holdings });
    const out = lowScoreHoldings({ axes: { value: axis([{ label: "NVDA", weight: .2, score: 80 }]), growth: axis([{ label: "MRNA", weight: .05, score: 0 }, { label: "NVDA", weight: .2, score: 100 }]),
      profitability: axis([]), health: axis([{ label: "ORCL", weight: .1, score: 28 }]) } }, evidence);
    expect(out.map(h => h.label)).toEqual(["ORCL", "MRNA"]);
    expect(out[1].items[0].reason).toContain("in the 12 months to 2026-09-30");
    expect(out[0].items[0].reason).toBeNull();
  });
});
