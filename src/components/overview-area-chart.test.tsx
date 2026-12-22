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
    expect(html).toContain('data-split-tag="forward"');
    expect(html).toContain("10-for-1 split");
    expect(html).not.toContain("4-for-1 split");
  });
  it("marks the monthly bar that contains a reverse split", () => {
    const monthly = [bar("2023-11-01T04:00:00Z", 5), bar("2023-12-01T05:00:00Z", 3), bar("2024-01-02T05:00:00Z", 2)];
    const html = renderToStaticMarkup(<OverviewAreaChart symbol="MULN" bars={monthly} source="test" fullHref="/chart/MULN" splits={[{ date: "2023-12-21", kind: "reverse", newRate: 1, oldRate: 100, label: "1-for-100 reverse split" }]}/>);
    expect(html).toContain('data-split-tag="reverse"');
  });
});

describe("compact stock chart information", () => {
  it("keeps the feed and return explanation in a closed disclosure, not inline above the chart", () => {
    const source="Alpaca SIP history · IEX live";
    const caption="1-day return: IEX trade vs. the previous regular close from the same feed.";
    const html=renderToStaticMarkup(<OverviewAreaChart symbol="SMX" bars={daily} source={source} referenceCaption={caption} referenceWarning="Chart bars are from 2024-06-11." previousClose={120} fullHref="/chart/SMX"/>);
    const disclosure=html.match(/<details\b[^>]*class="radar-overview-chart-info"[^>]*>[\s\S]*?<\/details>/)?.[0];
    expect(disclosure).toBeDefined();
    expect(disclosure).not.toMatch(/<details\b[^>]*\bopen(?:=|\s|>)/);
    expect(disclosure).toContain('aria-label="Chart data information"');
    expect(disclosure).toContain(source);
    expect(disclosure).toContain(caption);
    const visible=html.replace(disclosure!, "");
    expect(visible).not.toContain(source);
    expect(visible).not.toContain(caption);
    expect(visible).toContain("Prev close");
    expect(visible).toContain("Chart bars are from 2024-06-11.");
    expect(visible).toContain("SMX historical area chart");
  });
});
