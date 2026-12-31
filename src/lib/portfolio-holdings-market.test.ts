import { describe, expect, it } from "vitest";
import { estimateMarketGain, sharesFromValue, summarizeHoldingMarket } from "./portfolio-holdings-market";
import type { Holding } from "./personal-holdings";
import type { DelayedPortfolioMark } from "./portfolio-delayed";

const now = Date.parse("2026-12-21T14:52:00Z");
const asOf = "2026-12-21T14:34:00Z";
const holding = (account: string, label: string, shares: string | null, valueCents = 1): Holding =>
  ({ account, label, shares, valueCents });

describe("holdings market estimates", () => {
  it("recomputes combined and account estimates from the same positions on each refresh", () => {
    const rows = [holding("Demo A", "FICT", ".5"), holding("Demo B", "FICT", "2")];
    const marks = { FICT: { price: 12, previousClose: 10, asOf } };
    const before = summarizeHoldingMarket(rows, marks, now);
    expect(before).toMatchObject({ marketCents: 3000, dailyCents: 500, dailyRate: .2, priced: 2, compared: 2, positions: 2 });
    expect(summarizeHoldingMarket(rows.slice(0, 1), marks, now)).toMatchObject({ marketCents: 600, dailyCents: 100 });
    expect(summarizeHoldingMarket(rows.slice(1), marks, now)).toMatchObject({ marketCents: 2400, dailyCents: 400 });
    expect(summarizeHoldingMarket(rows, { FICT: { ...marks.FICT, price: 11 } }, now))
      .toMatchObject({ marketCents: 2750, dailyCents: 250, dailyRate: .1 });
    expect(rows.map(r => r.valueCents)).toEqual([1, 1]);
  });

  it("keeps missing quantities, stale trades and missing comparison closes out of the respective coverage", () => {
    const rows = [holding("Demo", "FICT", "2"), holding("Demo", "ZZZA", null),
      holding("Demo", "ZZZB", "4"), holding("Demo", "ZZZC", "1"), holding("Demo", "Unverified", "3")];
    const marks: Record<string, DelayedPortfolioMark> = {
      FICT: { price: 12, previousClose: 10, asOf }, ZZZA: { price: 100, previousClose: 90, asOf },
      ZZZB: { price: 3, previousClose: 2, asOf: "2026-12-18T20:00:00Z" },
      ZZZC: { price: 5, asOf }
    };
    expect(summarizeHoldingMarket(rows, marks, now))
      .toMatchObject({ marketCents: 2900, dailyCents: 400, dailyRate: .2, priced: 2, compared: 1, positions: 5, asOf });
  });

  it("does not treat an unavailable price as a zero or reuse a previous session after close", () => {
    expect(summarizeHoldingMarket([holding("Demo", "FICT", "1")],
      { FICT: { price: 12, previousClose: 10, asOf } }, Date.parse("2026-12-22T02:00:00Z")))
      .toMatchObject({ marketCents: null, dailyCents: null, dailyRate: null, priced: 0, compared: 0, positions: 1, asOf: null });
  });

  it("values holdings at the completed session's close only while no delayed session runs", () => {
    const rows = [holding("Demo", "FICT", "2"), holding("Demo", "ZZZA", "1")];
    const completed = { session: "2026-12-21", changes: {}, closes: { FICT: { close: 12, previousClose: 10 } }, source: "test", adjustmentMethod: "split" as const };
    expect(summarizeHoldingMarket(rows, {}, Date.parse("2026-12-22T02:00:00Z"), completed))
      .toMatchObject({ marketCents: 2400, dailyCents: 400, priced: 1, compared: 1, asOf: null, closeSession: "2026-12-21" });
    expect(summarizeHoldingMarket(rows, {}, now, completed)).toMatchObject({ marketCents: null, priced: 0, closeSession: null });
  });
});

it("compares market value with the implied buy cost on the same covered holdings only", () => {
  const rows = [
    {...holding("Demo A", "FICT", "2", 1800),appChangeBps:2000},
    {...holding("Demo B", "NOMARK", "1", 3000),appChangeBps:5000},
    holding("Demo B", "NOBASE", "1", 1200),
  ];
  const marks={FICT:{price:12,asOf},NOBASE:{price:40,asOf}};
  expect(estimateMarketGain(rows,marks,now)).toEqual({cents:900,rate:.6,compared:1});
  expect(estimateMarketGain(rows,{},now)).toBeNull();
});

describe("shares from value", () => {
  const row = (shares: string | null, valueCents: number | null): Holding => ({ account: "Demo", label: "FICT", shares, valueCents, appChangeBps: 729 });
  it("replaces a rounded count with value divided by price when they agree", () => {
    expect(sharesFromValue(row("0.01", 535), 855.91)).toBe("0.00625066");
    expect(sharesFromValue(row("2", 73), .365)).toBeNull(); // already exact
    expect(sharesFromValue(row("2", 74), .365)).toBe("2.02739726");
  });
  it("keeps the entered count when it disagrees, or a value or price is missing", () => {
    expect(sharesFromValue(row("0.004", 199), 190)).toBeNull();
    expect(sharesFromValue(row("0.01", null), 855.91)).toBeNull();
    expect(sharesFromValue(row(null, 535), 855.91)).toBeNull();
    expect(sharesFromValue(row("0.01", 535), undefined)).toBeNull();
    expect(sharesFromValue(row("0.01", 535), 0)).toBeNull();
  });
  it("makes the overall change match the broker's figure", () => {
    const fixed = { ...row("0.01", 535), shares: sharesFromValue(row("0.01", 535), 855.91) };
    const marks = { FICT: { price: 855.91, asOf } };
    expect(estimateMarketGain([row("0.01", 535)], marks, now)!.rate).toBeCloseTo(.716, 2);
    expect(estimateMarketGain([fixed], marks, now)!.rate).toBeCloseTo(.0729, 4);
  });
});
