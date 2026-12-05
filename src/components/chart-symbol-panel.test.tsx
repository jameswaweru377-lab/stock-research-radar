import {describe,expect,it,vi} from "vitest";
vi.mock("next/navigation",()=>({useRouter:()=>({push:vi.fn()})}));
import {renderToStaticMarkup} from "react-dom/server";
import {ChartSymbolPanel,chartStockWatchRow} from "./chart-symbol-panel";
const observation={symbol:"NVDA",price:110,previousClose:100,asOf:"2026-12-04T20:59:00Z",previousCloseAsOf:"2026-12-03T05:00:00Z"};
describe("Radar Pro research list",()=>{
 it("shows valid dated closed-session changes without claiming they are live",()=>{
  const row=chartStockWatchRow(observation,"NVDA",new Date("2026-12-05T09:00:00Z"));
  expect(row?.dated).toBe(true);expect(row?.change).toBeCloseTo(10);
 });
 it("rejects future or mismatched quotes and hides stale session changes during active sessions",()=>{
  expect(chartStockWatchRow(observation,"NVDA",new Date("2026-12-04T19:00:00Z"))).toBeNull();
  expect(chartStockWatchRow(observation,"AAPL",new Date("2026-12-05T09:00:00Z"))).toBeNull();
  expect(chartStockWatchRow(observation,"NVDA",new Date("2026-12-07T15:00:00Z"))?.change).toBeNull();
 });
 it("does not imply unknown prices are zero and renders both symbol categories",()=>{
  const html=renderToStaticMarkup(<ChartSymbolPanel symbol="NVDA" onClose={()=>{}} cryptoQuotes={[]}/>);
  expect(html).toContain("Research list");expect(html).toContain("Stock watchlist");expect(html).toContain("BTC/USD");expect(html).toContain("Price unavailable");expect(html).toContain("USD");expect(html).toContain("Dated observations");
 });
});
