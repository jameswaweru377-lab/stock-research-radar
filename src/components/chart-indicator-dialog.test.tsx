import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartIndicatorDialog, type ChartStudy } from "./chart-indicator-dialog";

const studies: ChartStudy[] = [
  { name: "Simple Moving Average (SMA 20)", category: "Moving averages", active: true, toggle: () => {} },
  { name: "HTF Sweep + CISD (Buy/Sell)", category: "Patterns", group: "Strategies", active: false, toggle: () => {} },
  { name: "Candlestick patterns", category: "Patterns", group: "Patterns", active: false, toggle: () => {} },
];

describe("ChartIndicatorDialog", () => {
  const html = renderToStaticMarkup(<ChartIndicatorDialog studies={studies} onClose={() => {}} onClear={() => {}} footer={<span>Glossary</span>}/>);
  it("uses the TradingView-style title, sections and script-type pills", () => {
    expect(html).toContain("Indicators, metrics, and strategies");
    expect(html).toContain("On this chart");
    expect(html).toContain("Built-in");
    expect(html).toContain("Technicals");
    for (const pill of ["Indicators", "Strategies", "Patterns"]) expect(html).toContain(`>${pill}</button>`);
    expect(html).toContain("Script name");
  });
  it("lists the first group by default and keeps a footer slot", () => {
    expect(html).toContain("Simple Moving Average");
    expect(html).not.toContain("HTF Sweep");
    expect(html).toContain("Glossary");
  });
  it("hides pills for groups with nothing in them", () => {
    const only = renderToStaticMarkup(<ChartIndicatorDialog studies={studies.slice(0, 1)} onClose={() => {}} onClear={() => {}}/>);
    expect(only).not.toContain(">Strategies</button>");
  });
});
