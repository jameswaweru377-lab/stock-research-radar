import { describe, expect, it } from "vitest";
import type { Portfolio } from "./paper-portfolio";
import { paperCosts } from "./paper-costs";

const fill = (side: "buy" | "sell", quantity: number, priceCents: number, feeCents = 0): Portfolio["events"][number] => ({ kind: "fill", at: "2026-12-01T15:00:00Z", cashAfterCents: 0, equityAfterCents: 0, order: { side, symbol: "EXEL", sector: "Healthcare", quantity, priceCents, feeCents } });
describe("paperCosts", () => {
  it("averages purchases with fees and scores a partial sale", () => {
    const { averageCents, sales } = paperCosts([fill("buy", 2, 1000, 100), fill("buy", 2, 2000, 100), fill("sell", 1, 2000)]);
    expect(averageCents.EXEL).toBe(1550);
    expect(sales[0].gainCents).toBe(450);
  });
  it("starts again after everything is sold", () => {
    const { averageCents } = paperCosts([fill("buy", .4, 1000), fill("sell", .4, 900), fill("buy", 1, 500)]);
    expect(averageCents.EXEL).toBe(500);
    expect(paperCosts([fill("buy", 1, 500), fill("sell", 1, 600)]).averageCents).toEqual({});
  });
});
