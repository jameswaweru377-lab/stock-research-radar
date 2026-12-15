import { describe, expect, it } from "vitest";
import type { ChartBar } from "./chart-intervals";
import { autoHtf, computeHtfSweepCisd, htfChoicesFor, validHtfChoice } from "./htf-sweep-cisd";

// Labelled synthetic data: a seeded random walk with swings, so the engine has sweeps to find.
function walk(count: number, seed = 11): ChartBar[] {
  let s = seed, p = 100;
  const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const out: ChartBar[] = [];
  for (let i = 0; i < count; i++) {
    const drift = Math.sin(i / 37) * 0.12, open = p, close = open + drift + (rnd() - 0.5) * 0.9;
    const high = Math.max(open, close) + rnd() * 0.35, low = Math.min(open, close) - rnd() * 0.35;
    out.push({ timestamp: new Date(Date.UTC(2026, 0, 5, 14, 30) + i * 60_000).toISOString(), open, high, low, close, volume: 1000 });
    p = close;
  }
  return out;
}

describe("HTF sweep + CISD engine", () => {
  const bars = walk(4000);
  const full = computeHtfSweepCisd(bars, 60);

  it("pairs the HTF with the chart timeframe as the original does", () => {
    expect([autoHtf(30), autoHtf(60), autoHtf(180), autoHtf(300), autoHtf(900), autoHtf(3600), autoHtf(14400), autoHtf(86400)]).toEqual([5, 15, 30, 60, 240, "D", "W", "M"]);
    expect(full.htfMinutes).toBe(15);
  });

  it("finds setups on a long series and keeps the level order valid for longs and shorts", () => {
    expect(full.setups.length).toBeGreaterThan(3);
    for (const s of full.setups) {
      if (s.dir === 1) expect(s.stop < s.entry && s.entry < s.tp1 && s.tp1 < s.tp2 && s.tp2 < s.tp3).toBe(true);
      else expect(s.stop > s.entry && s.entry > s.tp1 && s.tp1 > s.tp2 && s.tp2 > s.tp3).toBe(true);
      expect(s.score).toBeGreaterThanOrEqual(0);
      expect(s.score).toBeLessThanOrEqual(100);
    }
  });

  it("marks BUY and SELL only at real entries, and every entry has a matching order or market setup", () => {
    const entries = full.events.filter(e => e.type === "buy" || e.type === "sell");
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) expect(full.setups.some(s => s.id === e.id && s.dir === e.dir)).toBe(true);
    expect(entries.every(e => (e.type === "buy") === (e.dir === 1))).toBe(true);
  });

  it("does not look ahead: a prefix of the bars reproduces the same earlier events", () => {
    const cut = 2500, part = computeHtfSweepCisd(bars.slice(0, cut), 60);
    const early = full.events.filter(e => e.index < cut - 1).map(e => [e.type, e.index, e.id, e.price]);
    expect(part.events.filter(e => e.index < cut - 1).map(e => [e.type, e.index, e.id, e.price])).toEqual(early);
  });

  it("keeps statistics consistent with the closed trades", () => {
    const closes = full.events.filter(e => e.r !== undefined);
    expect(full.stats.trades).toBe(closes.length);
    expect(full.stats.netR).toBeCloseTo(closes.reduce((s, e) => s + (e.r ?? 0), 0), 9);
    expect(full.stats.wins + full.stats.losses).toBe(full.stats.trades);
  });

  it("is deterministic and survives empty and tiny inputs", () => {
    expect(computeHtfSweepCisd(bars, 60).events).toEqual(full.events);
    expect(computeHtfSweepCisd([], 60).stage).toBe("Waiting for an HTF trigger");
    expect(computeHtfSweepCisd(bars.slice(0, 5), 60).events).toEqual([]);
  });

  it("market entry mode enters on the signal bar", () => {
    const market = computeHtfSweepCisd(bars, 60, { entryMode: "Market" });
    expect(market.events.some(e => e.type === "order")).toBe(false);
    expect(market.events.some(e => e.type === "buy" || e.type === "sell")).toBe(true);
  });

  it("reports the TradingView panel data: HTF candles, close time, pair, setup anchors", () => {
    expect(full.size).toBe(4000);
    expect(full.htfCandles.length).toBe(9);
    expect(full.htfCandles.at(-1)?.live).toBe(true);
    expect(full.htfCandles.slice(0, -1).every(c => !c.live)).toBe(true);
    // 4000 one-minute bars from 14:30 UTC end at 09:09 on 8 Jan (UTC); that 15m candle closes at 09:15.
    expect(new Date(full.htfCloseAt!).toISOString()).toBe("2026-01-08T09:15:00.000Z");
    expect(full.config.pair).toBe("1m → 15m");
    expect(full.config.model).toBe("Breaker · Breaker Close");
    expect(full.config.stop).toBe("Structure · Sweep extreme");
    expect(full.prevHtf).not.toBeNull();
    const s = full.setups.at(-1)!;
    expect(s.swept && Number.isFinite(s.swept.price)).toBe(true);
    expect(s.extreme && s.extreme.bar <= s.index).toBe(true);
    if (s.zone) expect(s.zone.top).toBeGreaterThanOrEqual(s.zone.bottom);
    // The sweep extreme sits beyond the entry: below it for a long, above it for a short.
    expect(s.dir * (s.entry - s.extreme!.price)).toBeGreaterThan(0);
    expect(full.detail.lastEvent).toMatch(/^(Long|Short) limit placed @ |^Limit filled @ |^(TP3|SL|BE stop|Reversal close|Stopped on the fill bar) [+-]|^Order cancelled · /);
    expect(full.detail.lastEvent).toMatch(/\(\d+\)$/);
    expect(full.detail.next).toMatch(/^(Filters: Open|Tracking structure|Waiting: |Skipped: |Blocked: |Ignored: |Warming up|Next: |Entry )/);
    expect(full.detail.stage).toMatch(/^(Waiting for HTF trigger|(Sell|Buy)-side swept @ |(LONG|SHORT)( LIMIT · waiting for entry| · position open))/);
    expect(full.liquidity.every(q => q.side === "buy" || q.side === "sell")).toBe(true);
  });
  it("finds the HTF CISD: an HTF close through the open of the last opposite run", () => {
    const mk = (k: number, o: number, c: number) => Array.from({ length: 15 }, (_, j) => ({ timestamp: new Date(Date.UTC(2026, 0, 5, 14, 30) + (k * 15 + j) * 60_000).toISOString(), open: j === 0 ? o : c, high: Math.max(o, c) + .1, low: Math.min(o, c) - .1, close: j === 14 ? c : (j === 0 ? o : c), volume: 1 }));
    const series = [...mk(0, 100, 101), ...mk(1, 101, 99), ...mk(2, 99, 98), ...mk(3, 98, 101.5), ...mk(4, 101.5, 101.6)];
    const r = computeHtfSweepCisd(series, 60);
    expect(r.htfCisd?.dir).toBe(1);
    expect(r.htfCisd?.price).toBe(101);
  });
});

describe("higher timeframe choices", () => {
  it("offers 5m and 15m on a 1-minute chart, only 15m on 3 minutes, none from 15 minutes", () => {
    expect(htfChoicesFor(60).map(c => c.minutes)).toEqual([5, 15]);
    expect(htfChoicesFor(180).map(c => c.minutes)).toEqual([15]);
    expect(htfChoicesFor(900)).toEqual([]);
  });
  it("falls back to automatic when a saved choice does not fit the chart", () => {
    expect(validHtfChoice(5, 60)).toBe(5);
    expect(validHtfChoice(5, 300)).toBeNull();
    expect(validHtfChoice(null, 60)).toBeNull();
  });
  it("a chosen higher timeframe is used by the model", () => {
    const bars = Array.from({ length: 400 }, (_, i) => { const t = Date.parse("2026-12-11T14:30:00Z") + i * 60_000, p = 100 + Math.sin(i / 9) * 2; return { timestamp: new Date(t).toISOString(), open: p, high: p + 0.5, low: p - 0.5, close: p + 0.1, volume: 100 }; });
    expect(computeHtfSweepCisd(bars, 60, { htfMinutes: 5 }).htfMinutes).toBe(5);
    expect(computeHtfSweepCisd(bars, 60).htfMinutes).toBe(15);
  });
});
