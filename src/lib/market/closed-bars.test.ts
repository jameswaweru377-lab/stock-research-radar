import { expect, it } from "vitest";
import { closedBars } from "./closed-bars";

const bar = (timestamp: string) => ({ timestamp, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 });

it("drops the candle that is still forming and keeps finished ones", () => {
  const bars = [bar("2026-12-11T14:30:00Z"), bar("2026-12-11T14:35:00Z"), bar("2026-12-11T14:40:00Z")];
  const now = Date.parse("2026-12-11T14:42:10Z");
  expect(closedBars(bars, 5 * 60_000, now).map(b => b.timestamp)).toEqual(["2026-12-11T14:30:00Z", "2026-12-11T14:35:00Z"]);
});

it("keeps a candle once its period has ended", () => {
  const bars = [bar("2026-12-11T14:40:00Z")];
  expect(closedBars(bars, 5 * 60_000, Date.parse("2026-12-11T14:45:00Z"))).toHaveLength(1);
});

it("keeps every bar of a delayed feed", () => {
  const bars = [bar("2026-12-11T14:00:00Z"), bar("2026-12-11T14:15:00Z")];
  expect(closedBars(bars, 15 * 60_000, Date.parse("2026-12-11T14:45:00Z"))).toHaveLength(2);
});
