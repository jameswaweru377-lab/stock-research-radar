import { describe, expect, it } from "vitest";
import { estimateMarketGain, summarizeHoldingMarket } from "./portfolio-holdings-market";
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

it("uses a corrected app reference for bought cost without replacing delayed market prices", () => {
  const original = {...holding("Demo account","FICT","2",2000),appChangeBps:2500};
  const corrected = {...original,appReferenceValueCents:2500};
  const marks = {FICT:{price:12,previousClose:10,asOf}};
  expect(summarizeHoldingMarket([corrected],marks,now)).toEqual(summarizeHoldingMarket([original],marks,now));
  expect(estimateMarketGain([original],marks,now)).toEqual({cents:800,rate:.5,compared:1});
  expect(estimateMarketGain([corrected],marks,now)).toEqual({cents:400,rate:.2,compared:1});
  expect(estimateMarketGain([corrected],{},now)).toBeNull();
});
