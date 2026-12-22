import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HeatmapInfo, LiveMarketMap } from "./live-market-map";
import { marketMapGroups } from "../lib/market/market-map";

describe("heatmap information",()=>{
 it("keeps methodology inside a closed accessible tooltip initially",()=>{
  const text=renderToStaticMarkup(<HeatmapInfo count={30} date="2026-12-21" mode="cap"/>);
  expect(text).toContain('aria-label="About the market heatmap"');
  expect(text).toContain('aria-expanded="false"');
  expect(text).toContain('role="tooltip"');
  expect(text).toContain('hidden=""');
  expect(text).toContain("larger saved market values");
  expect(text).toContain("not whole-sector index returns");
  expect(text).toContain("2026-12-21");
 });
 it("keeps the tooltip accurate to daily-move sizing",()=>{
  const text=renderToStaticMarkup(<HeatmapInfo count={30} date="2026-12-21" mode="move"/>);
  expect(text).toContain("larger absolute moves");
  expect(text).not.toContain("larger saved market values");
 });
 it("renders only one copy of the description and retains the visible coverage status",()=>{
  const text=renderToStaticMarkup(<LiveMarketMap data={{session:"2026-12-21",groups:marketMapGroups([{symbol:"AAPL",name:"Apple",marketCap:10,session:{change:1}}])}} initialTime={Date.parse("2026-12-22T15:00:00Z")}/>);
  expect(text).toContain("0/1 with current-session moves");
  expect(text.match(/of the largest known US-listed companies from the/g)).toHaveLength(1);
  expect(text.indexOf('role="tooltip"')).toBeLessThan(text.indexOf("of the largest known"));
  expect(text.indexOf("of the largest known")).toBeLessThan(text.indexOf("Largest US companies by market value"));
 });
});
