import { describe, expect, it } from "vitest";
import { deriveOfficialReview, evaluateOfficialReview, normalizeIssuerEvents } from "./events";
import { assessFundamentals } from "../studio/fundamentals";
import { deriveCompanyResearch } from "../studio/snapshot-logic";
import type { SecResearchResult } from "./service";
import type { FundamentalEvidence, NewsEvidence, PerformanceEvidence } from "../studio/types";
import { deriveMarketResearch } from "../studio/snapshot-logic";

const now = new Date("2026-11-28T20:00:00Z");
const time = now.toISOString();
const cik = "0000320193";
const makeEvidence = (items: string, filed = "2026-11-27") => normalizeIssuerEvents({ cik, filings: { recent: { form: ["8-K"], filingDate: [filed], reportDate: [filed], accessionNumber: ["0000320193-26-000001"], items: [items] } } }, cik, time, now);
const fullFundamentals: FundamentalEvidence = { symbol: "TEST", status: "ok", source: "SEC", asOf: "2025-12-31", retrievedAt: time, financialHealth: "Strong", valuation: "Mid-range multiple", financialScore: 80, growthScore: 80, valuationScore: 80, revenueGrowth: 5, profitGrowth: 8, freeCashFlow: 10, debtToAssets: 20, pe: 20, reasons: [], cautions: [], coverage: 1 };
const prices = (symbol: string): PerformanceEvidence => ({ symbol, status: "ok", source: "IEX", asOf: "2026-11-27", retrievedAt: time, adjustmentMethod: "split", reason: null, latestClose: 120, returns: { "1d": 1, "1w": 1, "1m": 2, "3m": 3, "6m": 4, "1y": 12 }, sma20: 110, sma50: 100, sma200: 90, volatility: 20, relativeVolume: 1, points: [] });
const news: NewsEvidence = { status: "ok", source: "Alpaca", retrievedAt: time, reason: null, items: [] };
const market = deriveMarketResearch(prices("SPY"), [prices("TEST")]);
const profile = { symbol: "TEST", name: "Synthetic issuer", sector: "Technology", industry: "Software" };

describe("independent official SEC review gate", () => {
  it("collects only critical 8-K items within seven calendar days, not routine earnings or generic disclosures", () => {
    const review = deriveOfficialReview(makeEvidence("2.02,5.02,3.01,9.01"), cik, now);
    expect(review?.filings[0].codes).toEqual(["5.02", "3.01"]);
    expect(deriveOfficialReview(makeEvidence("2.02,7.01,8.01"), cik, now)).toBeNull();
    expect(deriveOfficialReview(makeEvidence("1.03", "2026-11-20"), cik, now)).toBeNull();
    expect(deriveOfficialReview(makeEvidence("1.03", "2026-11-21"), cik, now)?.filings[0].filed).toBe("2026-11-21");
    expect(deriveOfficialReview(makeEvidence("5.02"), "0000000001", now)).toBeNull();
  });
  it("revalidates checked-at freshness, filing date, issuer-specific URL and exact codes on a cached gate", () => {
    const review = deriveOfficialReview(makeEvidence("5.02"), cik, now)!;
    expect(evaluateOfficialReview(review, now).status).toBe("review");
    expect(evaluateOfficialReview(review, new Date("2026-11-30T20:00:00Z")).status).toBe("stale");
    expect(evaluateOfficialReview(review, new Date("2026-12-08T20:00:00Z")).status).toBe("none");
    expect(evaluateOfficialReview({ ...review, filings: [{ ...review.filings[0], url: "https://not-sec.example/" }] }, now).status).toBe("invalid");
    expect(evaluateOfficialReview({ ...review, filings: [{ ...review.filings[0], filed: "2026-12-01" }] }, now).status).toBe("invalid");
    expect(evaluateOfficialReview({ ...review, filings: [null as unknown as typeof review.filings[number]] }, now).status).toBe("invalid");
  });
  it("retains official review even with incomplete financial metrics and pauses ranking independently", () => {
    const sec: SecResearchResult = { status: "ok", source: "SEC", symbol: "TEST", company: "Synthetic issuer", cik, retrievedAt: time, history: {}, facts: [], ratios: [], filings: [], events: makeEvidence("5.02") };
    const incomplete = assessFundamentals("TEST", sec, 100, now);
    expect(incomplete.officialReview?.filings[0].codes).toEqual(["5.02"]);
    const gated = deriveCompanyResearch(profile, prices("TEST"), { ...fullFundamentals, officialReview: incomplete.officialReview }, news, market, now);
    expect(gated.status).toBe("under-review");
    expect(gated.score).toBeNull();
    expect(gated.cautions.join(" ")).toMatch(/SEC.*5\.02.*2026-11-27/i);
    expect(gated.cautions.join(" ")).toMatch(/not.*price impact|price impact.*not/i);
    expect(gated.cautions.join(" ")).not.toMatch(/CEO resigned/i);
    const routine = deriveCompanyResearch(profile, prices("TEST"), { ...fullFundamentals, officialReview: deriveOfficialReview(makeEvidence("2.02"), cik, now) ?? undefined }, news, market, now);
    expect(routine.status).toBe("researched");
  });
});
