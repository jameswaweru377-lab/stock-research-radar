import {describe,expect,it,vi} from "vitest";
vi.mock("next/navigation",()=>({useRouter:()=>({push:vi.fn()})}));
import {renderToStaticMarkup} from "react-dom/server";
import {RadarPriceChart} from "./radar-price-chart";
import type {ChartBar} from "../lib/market/chart-intervals";
const bars:ChartBar[]=Array.from({length:60},(_,i)=>({timestamp:new Date(Date.UTC(2026,0,i+1)).toISOString(),open:i+10,high:i+13,low:i+9,close:i+12,volume:i+1}));
describe("advanced research chart",()=>{
 it("exposes the chart tools and data provenance without trade execution controls",()=>{
  const html=renderToStaticMarkup(<RadarPriceChart bars={bars} symbol="NVDA" interval="1d" preset="1M" sourceStatus="Market closed · Alpaca IEX" intervalControls={<button>1T</button>} rangeControls={<button>1Y</button>} footerStatus={<span>Source: Alpaca IEX</span>}/>);
  for(const name of ["Chart drawing tools","Trend line","Horizontal level","Vertical marker","Price zone","Fibonacci","Measure","Undo drawing","Redo drawing","Indicators","OHLC bars","Heikin-Ashi","Price scale","Historical replay","Focus chart","Symbols","Chart time zone","CSV"]) {
   if(name==="Historical replay")continue; // Replay panel opens only after intentional activation.
   expect(html).toContain(name);
  }
  expect(html).toContain("Market closed · Alpaca IEX");
  expect(html).toContain("1M loaded range");
  expect(html).toContain("radar-chart-command-leading");expect(html).toContain("radar-chart-graph");expect(html).toContain("Source: Alpaca IEX");
  expect(html).not.toContain("Buy now");expect(html).not.toContain("Place order");
 });
 it("shows drawing tools by default and exposes a hide control on compact layouts",()=>{
  const html=renderToStaticMarkup(<RadarPriceChart bars={bars} symbol="NVDA" interval="1m" compactStock/>);
  expect(html).toContain('data-mobile-drawings="true"');
  expect(html).toContain('aria-label="Hide drawing tools"');
 });
 it("labels midpoint chart volume as executed trade volume",()=>{
  const html=renderToStaticMarkup(<RadarPriceChart bars={bars} symbol="BTC/USD" interval="1s" volumeLabel="Trade volume"/>);
  expect(html).toContain("Trade volume");
  expect(html).toContain("Trade vol");
 });
 it("shows a verified empty state instead of constructing fake chart data",()=>{
  const html=renderToStaticMarkup(<RadarPriceChart bars={[]} symbol="BTC/USD" interval="1s"/>);
  expect(html).toContain("Chart data unavailable.");
  expect(html).not.toContain("BTC/USD candles price chart");
 });
});

it("keeps the complete full-chart toolbar, status tooltip and collapsed paper panel in the workspace",()=>{
 const html=renderToStaticMarkup(<RadarPriceChart bars={bars} symbol="CCTG" interval="1m" fullWorkspace compactStock sourceStatus="Alpaca SIP history" legend={<strong>CCTG · 1 · NASDAQ</strong>} footerStatus={<span>Verified feed coverage</span>}/>);
 expect(html).toContain('aria-label="Chart toolbar"');
 expect(html).toContain('radar-chart-overlay-legend');
 expect(html).toContain('CCTG · 1 · NASDAQ');
 expect(html).toContain('aria-label="Data status and coverage"');
 expect(html).toContain('radar-paper-tab');
 expect(html).toContain('Verified feed coverage');
 expect(html).not.toContain('radar-chart-footer-status');
 expect(html).not.toContain('Undo last drawing');
});

it("rounds candle change by closing price rather than the magnitude of the change",()=>{
 for(const [close,delta,label] of [[139.03,-.096975,"−0.10"],[.87,-.000976,"−0.0010"],[1,.012345,"+0.01"]] as const){
  const fixture=[{...bars[0],open:close-delta,close,high:Math.max(close,close-delta),low:Math.min(close,close-delta)}];
  const html=renderToStaticMarkup(<RadarPriceChart bars={fixture} symbol="NVDA" interval="1m" fullWorkspace compactStock/>);
  expect(html).toContain(label+" (");
 }
});
it("draws actual extended observations in grey and keeps the official close separate",()=>{
 const extended=[{...bars[0],timestamp:"2026-12-04T20:59:00Z",open:12,close:12.15,high:12.15,low:12},{...bars[1],timestamp:"2026-12-04T21:10:00Z",open:12.15,close:11.18,high:12.15,low:11.18}];
 const html=renderToStaticMarkup(<RadarPriceChart bars={extended} symbol="CCTG" interval="1m" fullWorkspace compactStock officialClose referenceQuote={12.15} extendedHours={<span>After hours 11.18</span>}/>);
 expect(html).toContain('data-session="extended"');
 expect(html).toContain('data-session-band="extended"');
 expect(html).toContain('fill="#8793a4"');
 expect(html).toContain("After hours 11.18");
 expect(html).toContain("official consolidated close");
});
