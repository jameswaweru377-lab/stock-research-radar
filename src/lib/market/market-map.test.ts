import { expect, it } from "vitest";
import { marketMapGroups, treemap } from "./market-map";

const row = (symbol: string, marketCap: number, change: number | null, extra = {}) => ({ symbol, name: symbol, marketCap, session: { change }, ...extra });

it("fills the whole area in proportion to size without overlap", () => {
  const sizes = [50, 25, 15, 10], boxes = treemap(sizes, { x: 0, y: 0, w: 200, h: 100 });
  boxes.forEach((box, i) => expect(box.w * box.h).toBeCloseTo(sizes[i] * 200));
  for (const a of boxes) for (const b of boxes) if (a !== b)
    expect(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-6).toBe(false);
});
it("weights a group's move by company value and ignores missing prices", () => {
  const [tech] = marketMapGroups([row("AAPL", 300, 1), row("MSFT", 100, -1), row("NVDA", 600, null)]);
  expect(tech).toMatchObject({ kind: "tech", cap: 1000, change: 0.5 });
  expect(tech.stocks.map(stock => stock.symbol)).toEqual(["NVDA", "AAPL", "MSFT"]);
});
it("leaves out funds and companies with no known value, and never invents a move", () => {
  expect(marketMapGroups([row("SPY", 500, 1, { etf: true }), { symbol: "XOM", name: "Exxon" }])).toEqual([]);
  expect(marketMapGroups([row("XOM", 5, null)])[0].change).toBeNull();
  expect(treemap([], { x: 0, y: 0, w: 1, h: 1 })).toEqual([]);
});
