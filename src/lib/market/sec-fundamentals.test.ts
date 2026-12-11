import { describe, expect, it } from "vitest";
import { buildFundamentals, fetchSecFundamentals, fundamentalYear, MIN_FILERS, screenFundamentals, type SecFundamentals } from "./sec-fundamentals";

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
    });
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
    expect(urls.length).toBeLessThanOrEqual(16);
    expect(Object.keys(file.byTicker)).toHaveLength(1200);
  });
  it("fails instead of publishing a half-empty file", async () => {
    const fetcher = (async (url: string) => url.endsWith("company_tickers.json")
      ? Response.json(Object.fromEntries(Array.from({ length: 1200 }, (_, i) => [String(i), { cik_str: i + 1, ticker: "T" + i }])))
      : new Response("blocked", { status: 403 })) as typeof fetch;
    await expect(fetchSecFundamentals("Radar admin@example.com", fetcher, new Date("2026-12-11T00:00:00Z"), async () => {})).rejects.toThrow(/HTTP 403/);
  });
});
