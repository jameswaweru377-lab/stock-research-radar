import { describe, expect, it } from "vitest";
import { buildFundamentals, fetchSecFundamentals, fundamentalYear, latestQuarter, MIN_FILERS, screenFundamentals, type SecFundamentals } from "./sec-fundamentals";

const facts = (over: Partial<SecFundamentals> = {}): SecFundamentals => ({
  revenue: 1000, revenuePrior: 800, netIncome: 100, operatingCashFlow: 180, capex: 30, dilutedShares: 50,
  assets: 2000, liabilities: 1200, equity: 800, currentAssets: 600, currentLiabilities: 300, ...over,
});

describe("SEC fundamentals", () => {
  it("picks the latest calendar year whose annual reports are mostly filed", () => {
    expect(fundamentalYear(new Date("2026-12-11T00:00:00Z"))).toBe(2025);
    expect(fundamentalYear(new Date("2026-03-01T00:00:00Z"))).toBe(2024);
    expect(fundamentalYear(new Date("2026-04-20T00:00:00Z"))).toBe(2025);
  });
  it("derives margins, growth and multiples from reported facts and the completed close", () => {
    expect(screenFundamentals(facts(), "CY2025", 40)).toEqual({
      fiscalYear: "CY2025", revenue: 1000, netIncome: 100, freeCashFlow: 150, revenueGrowth: 25, netMargin: 10, fcfMargin: 15,
      roe: 12.5, liabilitiesToEquity: 1.5, currentRatio: 2, marketCap: 2000, pe: 20, ps: 2, pfcf: 13.33,
      dividendYield: null, payoutRatio: null, quarter: null, quarterRevenue: null, quarterRevenueGrowth: null, quarterNetIncome: null, quarterEarningsGrowth: null,
    });
  });
  it("prices profit on the last four quarters when they are known", () => {
    const recent = screenFundamentals(facts(), "CY2025", 40, null, "", { netIncomeTtm: 400, asOf: "CY2026Q3" })!;
    expect(recent).toMatchObject({ pe: 5, peBasis: "last 4 quarters to CY2026Q3", netIncome: 100 });
    // A yearly fallback in the quality file is no newer than the filing, so it is not used.
    expect(screenFundamentals(facts(), "CY2025", 40, null, "", { netIncomeTtm: 400, asOf: "CY2025" })).toMatchObject({ pe: 20 });
    expect(screenFundamentals(facts(), "CY2025", 40, null, "", { netIncomeTtm: -10, asOf: "CY2026Q3" })).toMatchObject({ pe: null });
  });
  it("leaves numbers unavailable instead of inventing them", () => {
    const loss = screenFundamentals(facts({ netIncome: -50, equity: -10, capex: null }), "CY2025", 40)!;
    expect(loss).toMatchObject({ pe: null, roe: null, liabilitiesToEquity: null, freeCashFlow: null, pfcf: null, netMargin: -5 });
    expect(screenFundamentals(facts(), "CY2025", null)).toMatchObject({ marketCap: null, pe: null, ps: null });
    expect(screenFundamentals(undefined, "CY2025", 40)).toBeUndefined();
  });
  it("joins frames by CIK and prefers the general revenue tag", () => {
    const frame = (entries: [number, number][]) => new Map(entries);
    const out = buildFundamentals({ AAA: 1, BBB: 2, NONE: 3 }, {
      year: 2025,
      current: { Revenues: frame([[1, 500]]), RevenueFromContractWithCustomerExcludingAssessedTax: frame([[1, 490], [2, 70]]), NetIncomeLoss: frame([[2, 7]]) },
      prior: { Revenues: frame([[1, 400]]) }, balance: { Assets: null },
    });
    expect(Object.keys(out)).toEqual(["AAA", "BBB"]);
    expect(out.AAA).toMatchObject({ revenue: 500, revenuePrior: 400, netIncome: null });
    expect(out.BBB).toMatchObject({ revenue: 70, netIncome: 7, assets: null });
  });
  it("downloads the frames politely with the configured User-Agent and falls back a year when thin", async () => {
    const urls: string[] = [], agents = new Set<string>();
    const many = (n: number) => ({ data: Array.from({ length: n }, (_, i) => ({ cik: i + 1, val: 1000 + i })) });
    const fetcher = (async (url: string, init: RequestInit) => {
      urls.push(url); agents.add(new Headers(init.headers).get("User-Agent") ?? "");
      if (url.endsWith("company_tickers.json")) return Response.json(Object.fromEntries(Array.from({ length: 1200 }, (_, i) => [String(i), { cik_str: i + 1, ticker: "T" + i }])));
      if (url.includes("/Revenues/USD/CY2025.json")) return Response.json(many(10));
      return Response.json(many(MIN_FILERS + 1));
    }) as typeof fetch;
    let waits = 0;
    const file = await fetchSecFundamentals("Radar research admin@example.com", fetcher, new Date("2026-12-11T00:00:00Z"), async () => { waits++; });
    expect(file.fiscalYear).toBe("CY2024");
    expect(urls.some(u => u.endsWith("/Assets/USD/CY2024Q4I.json"))).toBe(true);
    expect(urls.some(u => u.endsWith("/WeightedAverageNumberOfDilutedSharesOutstanding/shares/CY2024.json"))).toBe(true);
    expect([...agents]).toEqual(["Radar research admin@example.com"]);
    expect(waits).toBe(urls.length);
    // 16 annual requests, 5 fallback frames (consolidated profit, minority share, basic-and-diluted and basic shares, productive assets),
    // 5 cash and debt frames, 4 dividend frames, up to 7 for the latest quarter and 24 for the lifecycle phase.
    expect(urls.length).toBeLessThanOrEqual(61);
    expect(urls.some(u => u.endsWith("/PaymentsToAcquireProductiveAssets/USD/CY2024.json"))).toBe(true);
    expect(urls.some(u => u.endsWith("/WeightedAverageNumberOfShareOutstandingBasicAndDiluted/shares/CY2024.json"))).toBe(true);
    expect(urls.some(u => u.endsWith("/ProfitLoss/USD/CY2024.json"))).toBe(true);
    expect(urls.some(u => u.endsWith("/OperatingIncomeLoss/USD/CY2021.json"))).toBe(true);
    expect(urls.some(u => u.endsWith("/PaymentsForRepurchaseOfCommonStock/USD/CY2022.json"))).toBe(true);
    expect(file.byTicker.T0.years?.operatingIncome).toHaveLength(4);
    expect(file.quarter).toBe("CY2026Q3");
    expect(urls.some(u => u.endsWith("/CommonStockDividendsPerShareDeclared/USD-per-shares/CY2024.json"))).toBe(true);
    expect(urls.some(u => u.endsWith("/NetIncomeLoss/USD/CY2025Q3.json"))).toBe(true);
    expect(Object.keys(file.byTicker)).toHaveLength(1200);
  });
  it("labels the lifecycle phase from four calendar years and skips banks", () => {
    const years = { revenue: [1330, 1200, 1100, 1000], operatingIncome: [239.4, 192, 132, 100], operatingCashFlow: [200, 180, 160], capex: [20, 20, 20],
      dividendsPaid: [null, null, null], buybacks: [null, null, null], acquisitions: [null, null, null] };
    const row = screenFundamentals(facts({ revenue: 1330, years }), "CY2025", 40)!;
    expect(row.lifecycle).toMatchObject({ status: "labelled", phase: "operating-leverage", rank: 3, confidence: "high", growth: 10 });
    expect(screenFundamentals(facts({ years }), "CY2025", 40, null, "", null, "6022")!.lifecycle).toMatchObject({ status: "not-labelled", rank: null });
    // A year with neither revenue nor operating income ends the chain.
    const gap = { ...years, revenue: [1330, null, 1100, 1000], operatingIncome: [239.4, null, 132, 100] };
    expect(screenFundamentals(facts({ years: gap }), "CY2025", 40)!.lifecycle).toMatchObject({ status: "unclear" });
    expect(screenFundamentals(facts(), "CY2025", 40)!.lifecycle).toBeUndefined();
  });
  it("picks the latest calendar quarter whose 10-Qs are mostly filed", () => {
    expect(latestQuarter(new Date("2026-12-14T00:00:00Z"))).toEqual({ year: 2026, q: 3 });
    expect(latestQuarter(new Date("2026-08-20T00:00:00Z"))).toEqual({ year: 2026, q: 2 });
    expect(latestQuarter(new Date("2026-02-01T00:00:00Z"))).toEqual({ year: 2025, q: 3 });
    expect(latestQuarter(new Date("2026-04-01T00:00:00Z"))).toEqual({ year: 2025, q: 4 });
  });
  it("derives dividend yield, payout and latest-quarter growth without inventing figures", () => {
    const paid = screenFundamentals(facts({ dividendsPerShare: 1.2, dividendsPaid: 40, quarterRevenue: 300, quarterRevenuePrior: 250,
      quarterNetIncome: 30, quarterNetIncomePrior: 20 }), "CY2025", 40, "CY2026Q3")!;
    expect(paid).toMatchObject({ dividendYield: 3, payoutRatio: 40, quarter: "CY2026Q3", quarterRevenue: 300, quarterRevenueGrowth: 20, quarterEarningsGrowth: 50 });
    // Loss now, loss a year ago, a 50% "yield" and no quarter figures all stay blank.
    const odd = screenFundamentals(facts({ netIncome: -5, dividendsPerShare: 20, dividendsPaid: 40, quarterNetIncome: 10, quarterNetIncomePrior: -4 }), "CY2025", 40, "CY2026Q3")!;
    expect(odd).toMatchObject({ dividendYield: null, payoutRatio: null, quarterEarningsGrowth: null, quarterRevenueGrowth: null, quarter: "CY2026Q3" });
    expect(screenFundamentals(facts(), "CY2025", 40, "CY2026Q3")).toMatchObject({ quarter: null, dividendYield: null });
  });
  it("joins dividend and quarter frames by CIK", () => {
    const frame = (entries: [number, number][]) => new Map(entries);
    const out = buildFundamentals({ AAA: 1, BBB: 2 }, {
      year: 2025, current: {}, prior: {}, balance: {},
      dividends: { CommonStockDividendsPerShareCashPaid: frame([[1, 0.5]]), PaymentsOfDividends: frame([[1, 9], [2, 3]]) },
      quarter: { period: "CY2026Q3", current: { RevenueFromContractWithCustomerExcludingAssessedTax: frame([[2, 70]]) }, prior: { NetIncomeLoss: frame([[2, 4]]) } },
    });
    expect(out.AAA).toMatchObject({ dividendsPerShare: 0.5, dividendsPaid: 9, quarterRevenue: null });
    expect(out.BBB).toMatchObject({ dividendsPerShare: null, dividendsPaid: 3, quarterRevenue: 70, quarterNetIncomePrior: 4 });
  });
  it("marks later tickers of the same filer and leaves their price-based figures blank", () => {
    const frame = (entries: [number, number][]) => new Map(entries);
    // SEC lists the common share first; the preferred share of the same filer follows.
    const out = buildFundamentals({ BANK: 7, BANKP: 7, SOLO: 8 }, {
      year: 2025, current: { NetIncomeLoss: frame([[7, 2000], [8, 50]]), WeightedAverageNumberOfDilutedSharesOutstanding: frame([[7, 100], [8, 10]]) },
      prior: {}, balance: {}, dividends: { CommonStockDividendsPerShareDeclared: frame([[7, 4]]) },
    });
    expect(out.BANK.otherClass).toBeUndefined();
    expect(out.SOLO.otherClass).toBeUndefined();
    expect(out.BANKP.otherClass).toBe(true);
    const common = screenFundamentals(out.BANK, "CY2025", 200)!, preferred = screenFundamentals(out.BANKP, "CY2025", 20)!;
    expect(common).toMatchObject({ marketCap: 20000, pe: 10, dividendYield: 2 });
    expect(preferred).toMatchObject({ marketCap: null, pe: null, ps: null, pfcf: null, dividendYield: null, netIncome: 2000 });
  });
  it("leaves a P/E under 1 blank as a likely unit slip", () => {
    // Net income of 3,000 against a market value of 100: earnings above the whole company's value.
    expect(screenFundamentals(facts({ netIncome: 3000, dilutedShares: 10 }), "CY2025", 10)).toMatchObject({ marketCap: 100, pe: null });
    expect(screenFundamentals(facts({ netIncome: 100, dilutedShares: 10 }), "CY2025", 10)).toMatchObject({ pe: 1 });
  });
  it("fails instead of publishing a half-empty file", async () => {
    const fetcher = (async (url: string) => url.endsWith("company_tickers.json")
      ? Response.json(Object.fromEntries(Array.from({ length: 1200 }, (_, i) => [String(i), { cik_str: i + 1, ticker: "T" + i }])))
      : new Response("blocked", { status: 403 })) as typeof fetch;
    await expect(fetchSecFundamentals("Radar admin@example.com", fetcher, new Date("2026-12-11T00:00:00Z"), async () => {})).rejects.toThrow(/HTTP 403/);
  });
  it("leaves company size blank when the price is not for one ordinary share", () => {
    for (const name of ["HDFC Bank Limited Common Stock", "Nomura Holdings Inc ADR American Depositary Shares", "PDD Holdings Inc. - American Depositary Shares", "Alphabet Inc. - Depositary Shares representing a 1/20th Interest in Preferred Stock"])
      expect(screenFundamentals(facts(), "CY2025", 40, null, name)).toMatchObject({ marketCap: null, pe: null, dividendYield: null });
    expect(screenFundamentals(facts(), "CY2025", 40, null, "United Rentals, Inc. Common Stock")!.marketCap).not.toBeNull();
  });
  it("leaves company size blank when the share count was filed in the wrong unit", () => {
    expect(screenFundamentals(facts({ dilutedShares: 5e9, assets: 5e8, equity: 4e8 }), "CY2025", 10 * 30)!.marketCap).toBeNull();
    expect(screenFundamentals(facts({ dilutedShares: 24e9, assets: 160e9, equity: 120e9 }), "CY2025", 120)!.marketCap).toBe(2.88e12);
  });
});

describe("fallback facts for filers without the main tag", () => {
  const f = (entries: [number, number][]) => new Map(entries);
  it("uses consolidated profit less the minority share, and basic-and-diluted shares, only when the main fact is missing", () => {
    const out = buildFundamentals({ AAA: 1, BBB: 2, CCC: 3 }, {
      year: 2025, prior: {}, balance: {},
      current: {
        NetIncomeLoss: f([[1, 10]]),
        ProfitLoss: f([[1, 999], [2, 50], [3, 40]]),
        NetIncomeLossAttributableToNoncontrollingInterest: f([[2, 5]]),
        WeightedAverageNumberOfDilutedSharesOutstanding: f([[1, 100]]),
        WeightedAverageNumberOfShareOutstandingBasicAndDiluted: f([[1, 1], [2, 20]]),
      },
    });
    expect(out.AAA).toMatchObject({ netIncome: 10, dilutedShares: 100 });
    expect(out.BBB).toMatchObject({ netIncome: 45, dilutedShares: 20 });
    expect(out.CCC).toMatchObject({ netIncome: 40, dilutedShares: null });
  });
  it("uses basic shares only for a loss year with no diluted count", () => {
    const out = buildFundamentals({ LOSS: 1, GAIN: 2 }, {
      year: 2025, prior: {}, balance: {},
      current: { NetIncomeLoss: f([[1, -5], [2, 5]]), WeightedAverageNumberOfSharesOutstandingBasic: f([[1, 30], [2, 30]]) },
    });
    expect(out.LOSS.dilutedShares).toBe(30);
    expect(out.GAIN.dilutedShares).toBeNull();
  });
});
