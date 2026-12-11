import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HtfCisdDashboard, HtfCisdMarks, intervalSeconds } from "./htf-cisd-overlay";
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
    expect(html).toContain("▲ BUY");
    expect(html).toContain("3 trades");
    expect(html).toContain("Modelled research display");
  });
  it("does not show a finished setup as the current trade", () => {
    const ended: Result = { ...result, open: null, pending: null, setups: [{ ...result.setups[0], entry: 224.58, stop: 243.37 }],
      events: [...result.events, { type: "stop", index: 9, timestamp: "t", dir: 1, id: 1, price: 98, note: "Stopped out", r: -1 }] };
    const html = renderToStaticMarkup(<svg><HtfCisdDashboard result={ended} x={300} y={10} /></svg>);
    expect(html).not.toContain("224.58");
    expect(html).toContain("None open");
    expect(html).toContain("ended");
  });
  it("stops a finished setup's lines at the bar where it ended", () => {
    const ended: Result = { ...result, events: [...result.events, { type: "stop", index: 9, timestamp: "t", dir: 1, id: 1, price: 98, note: "Stopped out", r: -1 }] };
    const html = renderToStaticMarkup(<svg><HtfCisdMarks result={ended} offset={0} count={40} x={i => i * 10} y={p => 200 - p} left={0} right={400} top={0} bottom={200} /></svg>);
    expect(html).toContain('x2="90"');
    expect(html).not.toMatch(/x2="400" y1="100"/);
    const gone = renderToStaticMarkup(<svg><HtfCisdMarks result={ended} offset={20} count={20} x={i => i * 10} y={p => 200 - p} left={0} right={400} top={0} bottom={200} /></svg>);
    expect(gone).not.toContain("ENTRY");
  });
});
