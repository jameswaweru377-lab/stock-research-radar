import { describe, it, expect } from "vitest";
import {
  approveOrder, createPortfolio, parseCents, parseShares, portfolioMetrics, proposeOrder,
  readPortfolio, setKillSwitch, updateMark, writePortfolio, portfolioStorageKey,
  type Outcome, type OrderInput, type Portfolio,
} from "./paper-portfolio";

const at = "2026-11-28T12:00:00Z";
const unwrap = <T,>(result: Outcome<T>): T => {
  if (!result.ok) throw new Error(result.error);
  return result.value;
};
const buy = (symbol = "EXEL", sector = "Healthcare"): OrderInput => ({
  side: "buy", symbol, sector, quantity: 10, priceCents: 1000, feeCents: 100,
});
const start = () => unwrap(createPortfolio(100000, at));
const execute = (portfolio: Portfolio, order: OrderInput) =>
  unwrap(approveOrder(portfolio, unwrap(proposeOrder(portfolio, order)), at));

describe("cash-only paper portfolio", () => {
  it("uses integer cents and accepts bounded fractional share quantities", () => {
    expect(parseCents("12.34")).toBe(1234);
    expect(parseCents("0")).toBe(0);
    for (const input of ["12.345", "-5", "", "1e4", "NaN", "1,000"]) expect(parseCents(input)).toBeNull();
    expect(parseShares("12")).toBe(12);
    expect(parseShares("0.4")).toBe(0.4);
    expect(parseShares(".125")).toBe(0.125);
    for (const input of ["0", "0.00001", "-1", "1e2", ""]) expect(parseShares(input)).toBeNull();
  });

  it("uses virtual cash only, debits fees, records fills and credits net sale proceeds", () => {
    const initial = start();
    const proposal = unwrap(proposeOrder(initial, buy()));
    expect(initial.cashCents).toBe(100000); // proposal cannot mutate ledger
    expect(proposal.cashAfterCents).toBe(89900);
    const first = unwrap(approveOrder(initial, proposal, at));
    expect(first.positions[0]).toMatchObject({ symbol: "EXEL", quantity: 10, markCents: 1000 });
    expect(portfolioMetrics(first).equityCents).toBe(99900);
    const second = execute(first, { ...buy(), side: "sell", quantity: 4, priceCents: 1100 });
    expect(second.cashCents).toBe(94200);
    expect(second.positions[0].quantity).toBe(6);
    expect(portfolioMetrics(second)).toMatchObject({ equityCents: 100800, totalFeesCents: 200 });
    expect(second.events).toHaveLength(3);
    expect(second.events[2]).toMatchObject({ kind: "fill", at, order: { side: "sell", quantity: 4, priceCents: 1100, feeCents: 100 } });
  });

  it("rejects malformed orders, cash deficits and selling unowned shares", () => {
    const initial = start();
    for (const order of [
      { ...buy(), quantity: 0 }, { ...buy(), quantity: 0.00001 },
      { ...buy(), priceCents: 0 }, { ...buy(), feeCents: -1 },
      { ...buy(), quantity: 1001 }, { ...buy(), symbol: "<SCRIPT>" },
      { ...buy(), sector: "Other spelling" },
      { ...buy(), side: "sell" as const },
    ]) expect(proposeOrder(initial, order).ok).toBe(false);
    const owned = execute(initial, buy());
    expect(proposeOrder(owned, { ...buy(), side: "sell", quantity: 11 }).ok).toBe(false);
    expect(proposeOrder(owned, { ...buy(), sector: "Technology" }).ok).toBe(false);
  });

  it("enforces 15% position and 30% sector concentration after fees", () => {
    let current = start();
    expect(proposeOrder(current, { ...buy(), quantity: 15, feeCents: 100 }).ok).toBe(false);
    current = execute(current, { ...buy("EXEL"), quantity: 14, feeCents: 0 });
    current = execute(current, { ...buy("BBIO"), quantity: 14, feeCents: 0 });
    expect(proposeOrder(current, { ...buy("TGTX"), quantity: 3, feeCents: 0 }).ok).toBe(false);
    expect(proposeOrder(current, { ...buy("EXEL"), quantity: 2, feeCents: 0 }).ok).toBe(false);
    expect(proposeOrder(current, { ...buy("EPAM", "Technology"), quantity: 10, feeCents: 0 }).ok).toBe(true);
  });

  it("latches 15% drawdown on equity marks and never resumes exposure on price recovery", () => {
    let current = start();
    current = execute(current, { ...buy("EXEL"), feeCents: 0 });
    current = execute(current, { ...buy("EPAM", "Technology"), feeCents: 0 });
    current = unwrap(updateMark(current, "EXEL", 250, at));
    expect(current.drawdownLatched).toBe(false);
    current = unwrap(updateMark(current, "EPAM", 250, at));
    expect(portfolioMetrics(current).drawdownPercent).toBe(15);
    expect(current.drawdownLatched).toBe(true);
    expect(proposeOrder(current, { ...buy("ANF", "Consumer discretionary"), feeCents: 0 }).ok).toBe(false);
    current = unwrap(updateMark(current, "EXEL", 1000, at));
    current = unwrap(updateMark(current, "EPAM", 1000, at));
    expect(portfolioMetrics(current).drawdownPercent).toBe(0);
    expect(current.drawdownLatched).toBe(true);
    expect(proposeOrder(current, { ...buy(), side: "sell" }).ok).toBe(true);
  });

  it("checks the kill switch at both proposal and confirmation, and rejects obsolete proposals", () => {
    const initial = start();
    const proposal = unwrap(proposeOrder(initial, buy()));
    const halted = unwrap(setKillSwitch(initial, true, at));
    expect(proposeOrder(halted, buy()).ok).toBe(false);
    expect(approveOrder(halted, proposal, at).ok).toBe(false);
    const resumed = unwrap(setKillSwitch(halted, false, at));
    expect(approveOrder(resumed, proposal, at).ok).toBe(false);
    expect(approveOrder(resumed, unwrap(proposeOrder(resumed, buy())), at).ok).toBe(true);
  });

  it("blocks a buy that would breach drawdown using the hypothetical fill mark", () => {
    let current = start();
    current = execute(current, { ...buy("EXEL"), feeCents: 0 });
    current = execute(current, { ...buy("EPAM", "Technology"), feeCents: 0 });
    current = unwrap(updateMark(current, "EPAM", 1, at));
    expect(current.drawdownLatched).toBe(false);
    expect(proposeOrder(current, { ...buy("EXEL"), quantity: 1, priceCents: 1, feeCents: 0 }).ok).toBe(false);
  });
});

describe("paper ledger browser persistence", () => {
  function memory() {
    const map = new Map<string, string>();
    return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); } };
  }

  it("replays fills, marks and risk controls and rejects a tampered event", () => {
    const storage = memory();
    let current = execute(start(), buy());
    current = unwrap(updateMark(current, "EXEL", 600, at));
    current = unwrap(setKillSwitch(current, true, at));
    expect(readPortfolio(storage).status).toBe("empty");
    expect(writePortfolio(current, storage)).toBe(true);
    expect(readPortfolio(storage)).toEqual({ status: "ready", portfolio: current });
    storage.setItem(portfolioStorageKey, JSON.stringify({ version: 1, events: [
      ...current.events, { kind: "fill", at, order: buy("EPAM", "Technology"), cashAfterCents: 79800, equityAfterCents: 95800 },
    ] }));
    expect(readPortfolio(storage).status).toBe("invalid");
    expect(writePortfolio(current, storage)).toBe(false);
  });

  it("does not overwrite a newer risk-control event with an obsolete ledger", () => {
    const storage = memory();
    const initial = start();
    const obsoleteFill = execute(initial, buy());
    const halted = unwrap(setKillSwitch(initial, true, at));
    expect(writePortfolio(initial, storage)).toBe(true);
    expect(writePortfolio(halted, storage)).toBe(true);
    expect(writePortfolio(obsoleteFill, storage)).toBe(false);
    expect(readPortfolio(storage)).toEqual({ status: "ready", portfolio: halted });
  });

  it("restores the drawdown latch even after full recovery", () => {
    const storage = memory();
    let current = execute(start(), { ...buy("EXEL"), feeCents: 0 });
    current = execute(current, { ...buy("EPAM", "Technology"), feeCents: 0 });
    current = unwrap(updateMark(current, "EXEL", 1, at));
    current = unwrap(updateMark(current, "EPAM", 1, at));
    current = unwrap(updateMark(current, "EXEL", 1000, at));
    current = unwrap(updateMark(current, "EPAM", 1000, at));
    expect(writePortfolio(current, storage)).toBe(true);
    const restored = readPortfolio(storage);
    expect(restored.status).toBe("ready");
    if (restored.status !== "ready") throw new Error("Expected ready ledger");
    expect(restored.portfolio.drawdownLatched).toBe(true);
    expect(portfolioMetrics(restored.portfolio).drawdownPercent).toBe(0);
    expect(proposeOrder(restored.portfolio, buy("ANF", "Consumer discretionary")).ok).toBe(false);
  });

  it("fails closed when local storage is inaccessible", () => {
    const denied = { getItem: () => { throw Error(); }, setItem: () => { throw Error(); } };
    expect(readPortfolio(denied).status).toBe("unavailable");
    expect(writePortfolio(start(), denied)).toBe(false);
  });
});

it("preserves precise fractional purchases and sales through stored ledger replay",()=>{
 const storage=new Map<string,string>();
 const adapter={getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>{storage.set(key,value);}};
 const initial=start();
 const bought=execute(initial,{...buy("AAPL","Technology"),quantity:0.4,priceCents:35000,feeCents:0});
 expect(bought.cashCents).toBe(86000);
 expect(bought.positions[0].quantity).toBe(0.4);
 const sold=execute(bought,{...buy("AAPL","Technology"),side:"sell",quantity:0.1,priceCents:36000,feeCents:0});
 expect(sold.cashCents).toBe(89600);
 expect(sold.positions[0].quantity).toBe(0.3);
 expect(portfolioMetrics(sold).equityCents).toBe(100400);
 expect(writePortfolio(initial,adapter)).toBe(true);
 expect(writePortfolio(sold,adapter)).toBe(true);
 expect(readPortfolio(adapter)).toEqual({status:"ready",portfolio:sold});
});
it("rounds fractional market value to cents consistently and rejects a sub-cent order",()=>{
 const initial=start();
 const bought=execute(initial,{...buy(),quantity:0.3333,priceCents:1001,feeCents:0});
 expect(bought.cashCents).toBe(99666);
 expect(portfolioMetrics(bought).marketValueCents).toBe(334);
 expect(portfolioMetrics(bought).equityCents).toBe(100000);
 expect(proposeOrder(initial,{...buy(),quantity:0.0001,priceCents:1,feeCents:0}).ok).toBe(false);
});
