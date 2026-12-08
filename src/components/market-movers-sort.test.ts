import { describe, expect, it } from "vitest";
import { sortMoverRows } from "./market-movers";
import type { MarketMover } from "../lib/market/alpaca-movers";

const row = (symbol: string, percentChange: number, five?: number, price = 1): MarketMover =>
  ({ symbol, name: symbol, exchange: "", price, change: 0, percentChange, volume: null, turnover: null, splitAdjusted: false, observationAt: null, windowMoves: five === undefined ? undefined : { 5: five } } as unknown as MarketMover);

describe("movers column sorting", () => {
  const rows = [row("A", 10, 2), row("B", 30), row("C", 20, -1), row("D", 5, 7)];
  it("keeps provider order without a sort", () => { expect(sortMoverRows(rows, null).map(r => r.symbol)).toEqual(["A","B","C","D"]); });
  it("sorts any window column, empty cells last in both directions", () => {
    expect(sortMoverRows(rows, { key: 5, dir: "desc" }).map(r => r.symbol)).toEqual(["D","A","C","B"]);
    expect(sortMoverRows(rows, { key: 5, dir: "asc" }).map(r => r.symbol)).toEqual(["C","A","D","B"]);
  });
  it("sorts move and symbol", () => {
    expect(sortMoverRows(rows, { key: "move", dir: "desc" }).map(r => r.symbol)).toEqual(["B","C","A","D"]);
    expect(sortMoverRows(rows, { key: "symbol", dir: "asc" }).map(r => r.symbol)).toEqual(["A","B","C","D"]);
  });
});
