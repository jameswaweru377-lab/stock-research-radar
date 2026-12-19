import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { OverviewAreaChart } from "./overview-area-chart";
import type { ChartBar } from "../lib/market/chart-intervals";

const bar = (timestamp: string, close: number): ChartBar => ({ timestamp, close, open: close, high: close, low: close, volume: 1 });
const daily = [bar("2024-06-06T04:00:00Z", 1200), bar("2024-06-07T04:00:00Z", 1208), bar("2024-06-10T04:00:00Z", 121), bar("2024-06-11T04:00:00Z", 122)];

describe("stock page chart split markers", () => {
  it("marks a split on its ex-date and leaves out splits outside the period", () => {
    const html = renderToStaticMarkup(<OverviewAreaChart symbol="NVDA" bars={daily} source="test" fullHref="/chart/NVDA" splits={[
      { date: "2024-06-10", kind: "forward", newRate: 10, oldRate: 1, label: "10-for-1 split" },
      { date: "2021-07-20", kind: "forward", newRate: 4, oldRate: 1, label: "4-for-1 split" },
    ]}/>);
    expect(html).toContain('data-split-marker="forward"');
    expect(html).toContain("10-for-1 split");
    expect(html).not.toContain("4-for-1 split");
  });
  it("marks the monthly bar that contains a reverse split", () => {
    const monthly = [bar("2023-11-01T04:00:00Z", 5), bar("2023-12-01T05:00:00Z", 3), bar("2024-01-02T05:00:00Z", 2)];
    const html = renderToStaticMarkup(<OverviewAreaChart symbol="MULN" bars={monthly} source="test" fullHref="/chart/MULN" splits={[{ date: "2023-12-21", kind: "reverse", newRate: 1, oldRate: 100, label: "1-for-100 reverse split" }]}/>);
    expect(html).toContain('data-split-marker="reverse"');
  });
});
