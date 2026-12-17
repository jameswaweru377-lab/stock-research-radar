import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartIndicatorDialog, type ChartStudy } from "./chart-indicator-dialog";

const studies: ChartStudy[] = [
  { id: "rsi", active: true, toggle: () => {} },
  { id: "sma20", active: false, toggle: () => {} },
  { id: "patterns", active: false, toggle: () => {} },
  { id: "htfcisd", active: false, toggle: () => {} },
];

describe("ChartIndicatorDialog", () => {
  const html = renderToStaticMarkup(<ChartIndicatorDialog studies={studies} onClose={() => {}} onClear={() => {}}/>);
  it("shows picture cards as switches with plain names", () => {
    expect(html).toContain(">Indicators</h2>");
    expect(html).toContain("Heat");
    expect(html).toContain('role="switch" aria-checked="true"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain("Over 70 is hot, under 30 is cold");
  });
  it("groups cards and offers Turn off all N and Done", () => {
    for (const heading of ["In their own box", "On the candles", "Patterns", "Strategy"]) expect(html).toContain(heading);
    expect(html).toContain("Turn off all 1");
    expect(html).toContain(">Done</button>");
  });
  it("hides empty groups and the turn off button when nothing is on", () => {
    const none = renderToStaticMarkup(<ChartIndicatorDialog studies={[{ id: "sma20", active: false, toggle: () => {} }]} onClose={() => {}} onClear={() => {}}/>);
    expect(none).not.toContain("Strategy");
    expect(none).not.toContain("Turn off all");
  });
});
