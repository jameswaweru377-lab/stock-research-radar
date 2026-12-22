import { describe, expect, it } from "vitest";
import { mergeCompanyFacts, monthEndSessions, scoreSession, type BackfillProfile } from "./score-backfill";
import { backfillOutcomes, summarizeBackfill } from "./score-backfill-audit";
import { patchFacts } from "./score-backfill-patch";
import type { SecCompanyFactsPayload } from "../sec/types";
import type { DailyBar } from "./performance";

const D = "2021-03-31";
const profile: BackfillProfile = { symbol: "TST", name: "Test Co", sector: "Technology", industry: "Software" };

function bars(base: number, drift: number): DailyBar[] {
  const out: DailyBar[] = [];
  for (let t = Date.parse("2019-01-01"), i = 0; t <= Date.parse("2021-06-30"); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10), wd = new Date(t).getUTCDay();
    if (wd === 0 || wd === 6) continue;
    const close = base * (1 + drift * i) * (1 + 0.01 * Math.sin(i++));
    out.push({ date, open: close, high: close, low: close, close, volume: 0 });
  }
  return out;
}
const prices = { SPY: bars(300, 0.0004), TST: bars(50, 0.0008) };

type Obs = { start?: string; end: string; val: number; form: string; filed: string };
const fy = (year: number, val: number, filed: string, form = "10-K"): Obs => ({ start: `${year}-01-01`, end: `${year}-12-31`, val, form, filed });
function payload(extra: Record<string, Obs[]> = {}): SecCompanyFactsPayload {
  const usd: Record<string, Obs[]> = {
    Revenues: [fy(2019, 100, "2020-02-15"), fy(2019, 100, "2021-02-15"), fy(2020, 120, "2021-02-15")],
    NetIncomeLoss: [fy(2019, 10, "2020-02-15"), fy(2019, 10, "2021-02-15"), fy(2020, 15, "2021-02-15")],
    NetCashProvidedByUsedInOperatingActivities: [fy(2020, 20, "2021-02-15")],
    PaymentsToAcquirePropertyPlantAndEquipment: [fy(2020, 5, "2021-02-15")],
    Assets: [{ end: "2020-12-31", val: 200, form: "10-K", filed: "2021-02-15" }],
    Liabilities: [{ end: "2020-12-31", val: 80, form: "10-K", filed: "2021-02-15" }],
  };
  for (const [tag, rows] of Object.entries(extra)) usd[tag] = [...(usd[tag] ?? []), ...rows];
  return { cik: 1234, entityName: "Test Co", facts: {
    "us-gaap": Object.fromEntries(Object.entries(usd).map(([tag, rows]) => [tag, { units: { USD: rows } }])),
    dei: { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: "2021-02-01", val: 1_000_000, form: "10-K", filed: "2021-02-15" }] } } },
  } } as unknown as SecCompanyFactsPayload;
}
const restatement = (filed: string) => ({ NetIncomeLoss: [fy(2020, -5, filed, "10-K/A")], Revenues: [fy(2020, 50, filed, "10-K/A")] });
const run = (facts: SecCompanyFactsPayload) => scoreSession(D, [profile], prices, { TST: facts });

describe("point-in-time backfill: as-of rule", () => {
  it("scores the fixture from values filed on or before the date", () => {
    const row = run(payload()).companies[0];
    expect(row.status).toBe("researched");
    expect(row.score).toEqual(expect.any(Number));
    expect(row.fundamentalAsOf).toBe("2020-12-31");
  });
  it("never uses a value filed after the score date", () => {
    expect(run(payload(restatement("2021-04-01")))).toEqual(run(payload()));
    expect(run(payload(restatement("2021-04-01")))).toEqual(run(payload(restatement("2021-06-30"))));
  });
  it("does use a restatement filed on the score date itself (control: the fixture is sensitive)", () => {
    expect(run(payload(restatement(D))).companies[0]).toMatchObject({ status: "insufficient", score: null });
  });
  it("ignores prices after the score date", () => {
    const later = { ...prices, TST: prices.TST.map(b => b.date > D ? { ...b, close: b.close * 10 } : b) };
    expect(scoreSession(D, [profile], later, { TST: payload() })).toEqual(run(payload()));
  });
});

describe("backfill sessions and audit", () => {
  it("picks the last SPY bar of each complete month", () => {
    expect(monthEndSessions(prices.SPY, "2021-01-01", "2021-12-31")).toEqual(["2021-01-29", "2021-02-26", "2021-03-31", "2021-04-30", "2021-05-31"]);
  });
  it("starts outcomes at the first close after the morning-after capture day, and fails coverage on a small sample", () => {
    const sessions = [{ session: "2021-03-31", companies: [{ symbol: "TST", score: 80 }] }];
    const outcomes = backfillOutcomes(sessions, prices);
    const tst = new Map(prices.TST.map(b => [b.date, b.close]));
    // capture day 2021-04-01, so entry is 2021-04-02; 1 session later is 2021-04-05
    expect(outcomes[1][0].slice(0, 4)).toEqual(["2021-03-31", "TST", 80, (tst.get("2021-04-05")! / tst.get("2021-04-02")! - 1) * 100]);
    expect(outcomes[180]).toEqual([]); // window not complete yet
    const summary = summarizeBackfill({ version: 1, model: "durable-v2.2-pit", reconstructed: true, generatedAt: "2026-12-18T00:00:00Z", priceSource: "test", sessions, outcomes });
    expect(summary?.horizons.every(h => !h.coverageMet)).toBe(true);
    expect(summary?.scored).toBe(1);
  });
  it("rejects files that are not marked reconstructed or cite unknown sessions", () => {
    expect(summarizeBackfill({ version: 1, model: "durable-v2.2-pit", reconstructed: false, generatedAt: "x", priceSource: "x", sessions: [], outcomes: {} })).toBeNull();
    const outcomes = Object.fromEntries([1, 5, 30, 90, 180].map(h => [h, [["2020-01-31", "TST", 80, 1, 1]]]));
    expect(summarizeBackfill({ version: 1, model: "durable-v2.2-pit", reconstructed: true, generatedAt: "x", priceSource: "x", sessions: [], outcomes })).toBeNull();
  });
});

describe("predecessor SEC registrant", () => {
  it("scores a date before the switch from the old registrant's filings", () => {
    const empty = { cik: 9999, entityName: "New Holdco", facts: {} } as unknown as SecCompanyFactsPayload;
    expect(scoreSession(D, [profile], prices, { TST: empty }).companies[0].score).toBeNull();
    expect(scoreSession(D, [profile], prices, { TST: mergeCompanyFacts(empty, payload()) })).toEqual(run(payload()));
  });
  it("says which inputs were missing for an unscored month", () => {
    expect(run(payload(restatement(D))).companies[0].missing).toEqual(["pe"]);
  });
});

describe("backfill-only gap fillers keep the as-of rule", () => {
  const base = () => payload();
  const usd = (f: SecCompanyFactsPayload) => (f.facts as unknown as Record<string, Record<string, { units: Record<string, Obs[]> }>>);
  const patched = (f: SecCompanyFactsPayload) => patchFacts(f).payload;
  const scoreOf = (f: SecCompanyFactsPayload) => run(patched(f)).companies[0];
  const baseline = run(payload()).companies[0];

  it("capital spending filed as productive assets scores like property and equipment", () => {
    const f = base(); const g = usd(f)["us-gaap"];
    g.PaymentsToAcquireProductiveAssets = g.PaymentsToAcquirePropertyPlantAndEquipment; delete g.PaymentsToAcquirePropertyPlantAndEquipment;
    // The live reader now reads "productive assets" too, so it scores this without the patch.
    expect(run(f).companies[0]).toEqual(baseline);
    expect(scoreOf(f)).toEqual(baseline);
  });
  it("derives total liabilities from the same filing, and a later filing cannot leak in", () => {
    const f = base(); const g = usd(f)["us-gaap"];
    delete g.Liabilities;
    g.LiabilitiesAndStockholdersEquity = { units: { USD: [{ end: "2020-12-31", val: 200, form: "10-K", filed: "2021-02-15" }, { end: "2021-03-31", val: 1, form: "10-Q", filed: "2021-04-30" }] } };
    g.StockholdersEquity = { units: { USD: [{ end: "2020-12-31", val: 120, form: "10-K", filed: "2021-02-15" }, { end: "2021-03-31", val: 0, form: "10-Q", filed: "2021-04-30" }] } };
    expect(run(f).companies[0].score).toBeNull();
    expect(scoreOf(f)).toEqual(baseline);
  });
  it("does not derive liabilities from mismatched filings", () => {
    const f = base(); const g = usd(f)["us-gaap"];
    delete g.Liabilities;
    g.LiabilitiesAndStockholdersEquity = { units: { USD: [{ end: "2020-12-31", val: 200, form: "10-K", filed: "2021-02-15" }] } };
    g.StockholdersEquity = { units: { USD: [{ end: "2020-12-31", val: 120, form: "10-K", filed: "2021-02-16" }] } };
    expect(patchFacts(f).derived).not.toContain("liabilities");
  });
  it("keeps the first revenue tag when two tags disagree for one filing", () => {
    const f = base(); const g = usd(f)["us-gaap"];
    g.RevenueFromContractWithCustomerExcludingAssessedTax = { units: { USD: [fy(2020, 120, "2021-02-15"), fy(2019, 100, "2021-02-15")] } };
    g.Revenues = { units: { USD: [...g.Revenues.units.USD.slice(0, 1), fy(2019, 105, "2021-02-15"), fy(2020, 130, "2021-02-15")] } };
    expect(run(f).companies[0].score).toBeNull(); // control: conflicting tags drop the period
    expect(scoreOf(f)).toEqual(baseline);
  });
  it("uses diluted weighted shares when no cover-page total exists, shortest period only", () => {
    const f = base(); delete usd(f).dei;
    usd(f)["us-gaap"].WeightedAverageNumberOfDilutedSharesOutstanding = { units: { shares: [
      { start: "2020-01-01", end: "2020-12-31", val: 1_000_000, form: "10-K", filed: "2021-02-15" },
      { start: "2020-10-01", end: "2020-12-31", val: 999_000, form: "10-K", filed: "2021-02-15" },
      { start: "2021-01-01", end: "2021-03-31", val: 5, form: "10-Q", filed: "2021-04-30" },
    ] } };
    expect(run(f).companies[0].score).toBeNull();
    const out = patchFacts(f);
    expect(out.derived).toEqual(["shares"]);
    expect(run(out.payload).companies[0].status).toBe("researched");
  });
  it("uses total profit or loss when net income is not filed under its usual tag", () => {
    const f = base(); const g = usd(f)["us-gaap"];
    g.ProfitLoss = g.NetIncomeLoss; delete g.NetIncomeLoss;
    expect(run(f).companies[0].score).toBeNull();
    expect(scoreOf(f)).toEqual(baseline);
  });
  it("derives liabilities larger than liabilities-and-equity when equity is negative", () => {
    const f = base(); const g = usd(f)["us-gaap"];
    delete g.Liabilities;
    g.LiabilitiesAndStockholdersEquity = { units: { USD: [{ end: "2020-12-31", val: 200, form: "10-K", filed: "2021-02-15" }] } };
    g.StockholdersEquity = { units: { USD: [{ end: "2020-12-31", val: -20, form: "10-K", filed: "2021-02-15" }] } };
    expect(usd(patchFacts(f).payload)["us-gaap"].Liabilities.units.USD[0].val).toBe(220);
  });
  it("does not touch share counts when a cover-page total exists", () => {
    const f = base();
    usd(f)["us-gaap"].WeightedAverageNumberOfDilutedSharesOutstanding = { units: { shares: [{ start: "2020-01-01", end: "2020-12-31", val: 7, form: "10-K", filed: "2021-02-15" }] } };
    expect(patchFacts(f).derived).not.toContain("shares");
  });
  it("leaves complete data untouched and does not change its input", () => {
    const f = base(); const before = JSON.stringify(f);
    expect(patchFacts(f).derived).toEqual([]);
    expect(JSON.stringify(f)).toBe(before);
  });
});
