import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HtfCandlePanel, HtfCisdDashboard, HtfCisdMarks, dashboardRows, intervalSeconds } from "./htf-cisd-overlay";
import type { Result } from "../lib/market/htf-sweep-cisd";

const result: Result = {
  events: [
    { type: "buy", index: 5, timestamp: "t", dir: 1, id: 1, price: 100, note: "Breaker close" },
    { type: "sell", index: 7, timestamp: "t", dir: -1, id: 2, price: 110, note: "Breaker close" },
  ],
  setups: [{ id: 1, dir: 1, index: 5, entry: 100, stop: 98, tp1: 102, tp2: 104, tp3: 106, score: 70, tags: "FVG", market: false, entrySource: "brC", stopSource: "piv", tp3Source: "R" }],
  htfMinutes: 60, bias: 1, stage: "Position open", next: "Waiting", last: { dir: 1, index: 5, score: 70 },
  levels: { highs: [112], lows: [95] }, open: null, pending: null,
  stats: { trades: 3, wins: 2, losses: 1, netR: 2, avgR: 0.67, profitFactor: 3, last10: [true, true, false] },
  size: 20, liquidity: [{ price: 112, bar: 1, side: "buy" }, { price: 95, bar: 2, side: "sell" }], sweptExtremes: [],
  htfCandles: [], htfCisd: null, htfCloseAt: null, prevHtf: null,
  detail: { stage: "Waiting for an HTF sweep", next: "Sweep of an HTF high or low", lastEvent: "Short filled (12)" },
  config: { model: "Breaker - Breaker Close", entry: "Limit", stop: "Structure - Sweep extreme", filters: "Open", pair: "1m → 15m" },
  trade: null, pendingDetail: null,
};

describe("HTF Sweep + CISD overlay", () => {
  it("parses chart intervals", () => {
    expect([intervalSeconds("1m"), intervalSeconds("15m"), intervalSeconds("1h"), intervalSeconds("1d")]).toEqual([60, 900, 3600, 86400]);
  });
  it("draws BUY and SELL labels and setup lines", () => {
    const html = renderToStaticMarkup(<svg><HtfCisdMarks result={result} offset={0} count={20} x={i => i * 10} y={p => 200 - p} left={0} right={400} top={0} bottom={200} /></svg>);
    expect(html).toContain(">BUY<");
    expect(html).toContain(">SELL<");
    expect(html).toContain("ENTRY");
    expect(html).toContain("TP3");
  });
  it("shows the dashboard with the buy signal and stats", () => {
    const html = renderToStaticMarkup(<svg><HtfCisdDashboard result={result} x={300} y={10} /></svg>);
    expect(html).toContain("Sweep CISD · Bullish");
    expect(html).toContain("Long · 70 (14)");
    expect(html).toContain("Modelled research display");
  });
  it("does not show a finished setup as the current trade", () => {
    const ended: Result = { ...result, open: null, pending: null, setups: [{ ...result.setups[0], entry: 224.58, stop: 243.37 }],
      events: [...result.events, { type: "stop", index: 9, timestamp: "t", dir: 1, id: 1, price: 98, note: "Stopped out", r: -1 }] };
    const html = renderToStaticMarkup(<svg><HtfCisdDashboard result={ended} x={300} y={10} /></svg>);
    expect(html).not.toContain("224.58");
    expect(html).toContain("Flat · waiting for signal");
  });
  it("stops a finished setup's lines at the bar where it ended", () => {
    const ended: Result = { ...result, events: [...result.events, { type: "stop", index: 9, timestamp: "t", dir: 1, id: 1, price: 98, note: "Stopped out", r: -1 }] };
    const html = renderToStaticMarkup(<svg><HtfCisdMarks result={ended} offset={0} count={40} x={i => i * 10} y={p => 200 - p} left={0} right={400} top={0} bottom={200} /></svg>);
    expect(html).toContain('x2="90"');
    expect(html).not.toMatch(/x2="400" y1="100"/);
    const gone = renderToStaticMarkup(<svg><HtfCisdMarks result={ended} offset={20} count={20} x={i => i * 10} y={p => 200 - p} left={0} right={400} top={0} bottom={200} /></svg>);
    expect(gone).not.toContain("ENTRY");
  });
  it("lists the dashboard rows TradingView's Sweep CISD shows", () => {
    const rows = dashboardRows({ ...result, htfMinutes: 15, htfCloseAt: 1_000_000 + 252_000 }, 1_000_000);
    const keys = rows.map(r => r.section?.replace(/^— | —$/g, "") ?? r.k);
    for (const k of ["Now", "Stage", "Next", "Last", "Market", "HTF Bias", "Pair", "HTF Close", "Last Signal", "Setup", "Model", "Entry", "Stop", "Filters", "Trade", "Stats · All-Time", "Trades", "Wins", "Losses", "Win Rate", "Net R", "Profit F.", "Form", "HTF Close"]) expect(keys).toContain(k);
    expect(rows.find(r => r.k === "HTF Close")?.v).toBe("04:12");
    expect(rows.find(r => r.k === "Last Signal")?.v).toBe("Long · 70 (14)");
    expect(rows.find(r => r.k === "Win Rate")?.v).toBe("66.7%  ▰▰▰▰▰▱▱▱");
    expect(rows.find(r => r.k === "Net R")?.v).toBe("+2R · avg +0.67R");
    expect(rows.find(r => r.k === "Form")?.v).toBe("▰▰▱");
    expect(rows.some(r => r.v === "Flat · waiting for signal")).toBe(true);
  });
  it("shows the open trade's levels with targets reached", () => {
    const rows = dashboardRows({ ...result, trade: { dir: 1, entry: 100, stop: 100, tp1: 102, tp2: 104, tp3: 106, be: true, hit1: true, hit2: false, rr1: 1, slPct: 2 } });
    expect(rows.find(r => r.k === "SL")?.v).toBe("BE @ 100.00");
    expect(rows.find(r => r.k === "TP1")?.v).toBe("✓ 102.00");
  });
  it("draws HTF candles with sweep marks, the HTF CISD and the close countdown", () => {
    const candles = [
      { o: 100, h: 104, l: 99, c: 103, start: 0, startTime: "a", sweptHigh: false, sweptLow: false, live: false },
      { o: 103, h: 106, l: 98, c: 99, start: 15, startTime: "b", sweptHigh: true, sweptLow: true, live: false },
      { o: 99, h: 105, l: 98.5, c: 104, start: 30, startTime: "c", sweptHigh: false, sweptLow: false, live: true },
    ];
    const html = renderToStaticMarkup(<svg><HtfCandlePanel result={{ ...result, htfMinutes: 15, htfCandles: candles, htfCisd: { dir: 1, price: 103, candle: -1 }, htfCloseAt: 90_000 }} x0={300} step={4} y={p => 300 - p} top={0} bottom={300} now={0} /></svg>);
    expect(html.match(/<rect/g)?.length).toBe(3);
    expect(html.match(/stroke="#16a36a"/g)?.length).toBe(1);
    expect(html).toContain("+CISD");
    expect(html).toContain("(01:30)");
  });
  it("draws limit orders with their cancel reason and trade outcomes in R", () => {
    const r: Result = { ...result,
      setups: [{ ...result.setups[0], id: 3, index: 2, zone: { top: 101, bottom: 99, from: 1, kind: "Breaker" }, cisd: { price: 100.5, bar: 1 }, swept: { price: 97, bar: 0 }, tags: "Discount" },
        { ...result.setups[0], id: 4, index: 8, entry: 100, stop: 98 }],
      events: [{ type: "order", index: 2, timestamp: "t", dir: 1, id: 3, price: 100, note: "Buy limit placed" }, { type: "cancel", index: 6, timestamp: "t", dir: 1, id: 3, price: 100, note: "TP1 reached before fill" },
        { type: "order", index: 8, timestamp: "t", dir: 1, id: 4, price: 100, note: "Buy limit placed" }, { type: "buy", index: 9, timestamp: "t", dir: 1, id: 4, price: 100, note: "Limit filled" },
        { type: "tp3", index: 14, timestamp: "t", dir: 1, id: 4, price: 106, note: "TP3", r: 3 }] };
    const html = renderToStaticMarkup(<svg><HtfCisdMarks result={r} offset={0} count={20} x={i => i * 10} y={p => 200 - p} left={0} right={400} top={0} bottom={200} /></svg>);
    expect(html).toContain("LIMIT ✕ TP1 reached before fill");
    expect(html).toContain("TP3 +3.0R");
    expect(html).toContain("+cisd");
    expect(html).toContain("Discount");
    expect(html).toContain('data-htfcisd-zone="Breaker"');
  });
  it("shows the HTF countdown only while the candle is forming now", () => {
    const r = { ...result, htfMinutes: 15 as const, htfCloseAt: 900_000 };
    expect(dashboardRows(r, 900_000 - 61_000).find(x => x.k === "HTF Close")?.v).toBe("01:01");
    expect(dashboardRows(r, 900_000).find(x => x.k === "HTF Close")?.v).toBe("n/a");
    expect(dashboardRows(r, 900_000 - 20 * 60_000).find(x => x.k === "HTF Close")?.v).toBe("n/a");
    expect(dashboardRows(r).find(x => x.k === "HTF Close")?.v).toBe("n/a");
  });
});
