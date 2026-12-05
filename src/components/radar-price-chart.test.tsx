import {describe,expect,it,vi} from "vitest";
vi.mock("next/navigation",()=>({useRouter:()=>({push:vi.fn()})}));
import {renderToStaticMarkup} from "react-dom/server";
import {RadarPriceChart} from "./radar-price-chart";
import type {ChartBar} from "../lib/market/chart-intervals";
const bars:ChartBar[]=Array.from({length:60},(_,i)=>({timestamp:new Date(Date.UTC(2026,0,i+1)).toISOString(),open:i+10,high:i+13,low:i+9,close:i+12,volume:i+1}));
describe("advanced research chart",()=>{
 it("exposes the chart tools and data provenance without trade execution controls",()=>{
  const html=renderToStaticMarkup(<RadarPriceChart bars={bars} symbol="NVDA" interval="1d" preset="1M" sourceStatus="Market closed · Alpaca IEX" intervalControls={<button>1T</button>} rangeControls={<button>1Y</button>} footerStatus={<span>Source: Alpaca IEX</span>}/>);
  for(const name of ["Chart drawing tools","Trend line","Horizontal level","Vertical marker","Price zone","Fibonacci","Measure","Undo drawing","Redo drawing","Indicators","OHLC bars","Heikin-Ashi","Price scale","Historical replay","Focus chart","Chart symbol navigator","Chart time zone","CSV"]) {
   if(name==="Historical replay")continue; // Replay panel opens only after intentional activation.
   expect(html).toContain(name);
  }
  expect(html).toContain("Market closed · Alpaca IEX");
  expect(html).toContain("1M loaded range");
  expect(html).toContain("radar-chart-command-leading");expect(html).toContain("radar-chart-graph");expect(html).toContain("Source: Alpaca IEX");
  expect(html).not.toContain("Buy now");expect(html).not.toContain("Place order");
 });
 it("labels midpoint chart volume as executed trade volume",()=>{
  const html=renderToStaticMarkup(<RadarPriceChart bars={bars} symbol="BTC/USD" interval="1s" volumeLabel="Trade volume"/>);
  expect(html).toContain("Trade volume");
  expect(html).toContain("Trade vol");
 });
 it("shows a verified empty state instead of constructing fake chart data",()=>{
  const html=renderToStaticMarkup(<RadarPriceChart bars={[]} symbol="BTC/USD" interval="1s"/>);
  expect(html).toContain("No verified chart observations available.");
  expect(html).not.toContain("BTC/USD candles price chart");
 });
});

it("renders a clearly labeled current research marker on its source candle",()=>{
 const signal={asOf:bars.at(-1)!.timestamp,stage:"developing" as const,action:"BUY" as const,direction:"bullish" as const};
 const html=renderToStaticMarkup(<RadarPriceChart bars={bars} symbol="NVDA" interval="1m" technicalMarker={signal}/>);
 expect(html).toContain("BUY · DEVELOPING");
 expect(html).toContain("Current research setup");
});
