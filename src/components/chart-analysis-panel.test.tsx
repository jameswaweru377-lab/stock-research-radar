import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChartAnalysisControls } from "./chart-analysis-panel";
import { RiskObservationPanel } from "./confirmed-risk-observations";

it("renders the technical-analysis controls as a separate compact toolbar", () => {
  const markup = renderToStaticMarkup(<ChartAnalysisControls
    enabledFeatures={["Candlestick patterns","Market structure"]}
    onToggle={()=>{}}
  />);
  expect(markup).toContain("<details><summary>Pattern drawings</summary>");
  expect(markup).toContain("Drawing only. Tested on our data: no better than random.");
  expect(markup).toContain('aria-label="Technical analysis overlays"');
  expect(markup).toContain('aria-pressed="true">Candlestick patterns<small>');
  expect(markup).toContain('aria-pressed="true">Market structure<small>');
  expect(markup).toContain('aria-pressed="false">Liquidity sweeps<small>');
});

it("supports expanding and collapsing the right-hand risk panel", () => {
  const expanded = renderToStaticMarkup(<RiskObservationPanel symbol="NVDA" collapsed={false} onToggle={()=>{}}/>);
  expect(expanded).toContain('aria-label="Collapse risk observations"');
  const collapsed = renderToStaticMarkup(<RiskObservationPanel symbol="NVDA" collapsed={true} onToggle={()=>{}}/>);
  expect(collapsed).toContain('aria-label="Expand risk observations"');
  expect(collapsed).toContain('data-collapsed="true"');
});
