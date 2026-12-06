import { describe, expect, it } from "vitest";
import { chartGeometry, chartWindow, moveChartWindow, zoomChartWindow, chartPrice, chartPriceDomain, defaultChartSlots, pannableChartWindow, movePannableChartWindow } from "./chart-viewport";
import type { ChartBar } from "./chart-intervals";

const bars: ChartBar[] = Array.from({length: 240}, (_,i)=>({timestamp:new Date(1700000000000+i*1000).toISOString(),open:100,high:101,low:99,close:100,volume:0.1}));
describe("responsive chart geometry",()=>{
  it("uses the available pixels at phone, laptop and wide-monitor sizes",()=>{
    for(const [w,h] of [[320,360],[768,500],[1440,720],[2560,1200]]) {
      const g=chartGeometry(w,h,true);
      expect(g.width).toBe(w);
      expect(g.height).toBe(h);
      expect(g.right).toBeLessThan(w);
      expect(g.right-g.left).toBeGreaterThan(w*.66);
      expect(g.priceBottom).toBeLessThan(g.volumeBottom);
      expect(g.volumeBottom).toBeLessThan(h);
    }
    expect(chartGeometry(2560,1200,true).capacity).toBeGreaterThan(chartGeometry(320,360,true).capacity);
  });
  it("opens fast charts on fifty recent candles while preserving full minute-chart density",()=>{
    expect(defaultChartSlots(120,true)).toBe(50);
    expect(defaultChartSlots(40,true)).toBe(40);
    expect(defaultChartSlots(120,false)).toBe(120);
    expect(defaultChartSlots(5,true)).toBe(8);
  });
  it("gives normal-minute candles more horizontal spacing than fast intervals",()=>{
    const minute=chartGeometry(1440,720,true,0,false);
    const fast=chartGeometry(1440,720,true,0,true);
    expect(minute.capacity).toBeLessThan(fast.capacity);
    expect(minute.capacity).toBeGreaterThan(100);
  });
  it("uses the volume space for prices when volume is disabled",()=>{
    expect(chartGeometry(800,500,false).priceBottom).toBeGreaterThan(chartGeometry(800,500,true).priceBottom);
  });
  it("fits fast candles tightly while keeping normal intervals more padded",()=>{
    const observed:ChartBar[]=[{timestamp:"2026-12-05T13:00:00.000Z",open:42000.1,high:42000.5,low:41999.5,close:42000.2,volume:.4}];
    const fast=chartPriceDomain(observed,"1s");
    const tick=chartPriceDomain(observed,"1 tick");
    const normal=chartPriceDomain(observed,"1m");
    expect(fast.low).toBeLessThan(observed[0].low);
    expect(fast.high).toBeGreaterThan(observed[0].high);
    expect(fast.high-fast.low).toBeLessThan(normal.high-normal.low);
    expect(tick.high-tick.low).toBeCloseTo(fast.high-fast.low,10);
  });
  it("returns a safe domain for an empty chart and flat-price candles",()=>{
    expect(chartPriceDomain([],"1s")).toEqual({low:0,high:1});
    const flat:ChartBar[]=[{timestamp:"2026-12-05T13:00:00.000Z",open:42000,high:42000,low:42000,close:42000,volume:0}];
    const domain=chartPriceDomain(flat,"1s");
    expect(domain.low).toBeLessThan(42000);
    expect(domain.high).toBeGreaterThan(42000);
  });
  it("formats fractional cryptocurrency prices without rounding them to zero",()=>{
    expect(chartPrice(.00001234)).toBe("0.00001234");
    expect(chartPrice(123456.78)).toBe("123,456.78");
  });
});
describe("chart window",()=>{
  it("follows the newest actual candle by default and bounds empty windows",()=>{
    expect(chartWindow([],null,40)).toEqual({start:0,end:0,bars:[]});
    expect(chartWindow(bars,null,40).bars).toEqual(bars.slice(-40));
    const updated=[...bars,{...bars[0],timestamp:new Date(1700000240000).toISOString()}];
    expect(chartWindow(updated,null,40).bars.at(-1)).toEqual(updated.at(-1));
  });
  it("keeps historical candles anchored while new trades arrive",()=>{
    const end=moveChartWindow(bars,null,40,-20);
    const original=chartWindow(bars,end,40);
    const updated=[...bars,{...bars[0],timestamp:new Date(1700000240000).toISOString()}];
    expect(chartWindow(updated,end,40).bars).toEqual(original.bars);
    expect(moveChartWindow(bars,end,40,100)).toBeNull();
  });
  it("does not scroll past the first bar or beyond the newest bar",()=>{
    expect(chartWindow(bars,moveChartWindow(bars,null,40,-10000),40).start).toBe(0);
    expect(moveChartWindow(bars,null,40,10000)).toBeNull();
  });
  it("zooms within available history without generating prices",()=>{
    expect(zoomChartWindow(40,1,240)).toBeLessThan(40);
    expect(zoomChartWindow(40,-1,240)).toBeGreaterThan(40);
    expect(zoomChartWindow(8,1,240)).toBe(8);
    expect(zoomChartWindow(240,-1,240)).toBe(240);
    expect(zoomChartWindow(8,1,2)).toBe(2);
  });
});
it("gives second and tick charts more vertical price space without changing minute charts",()=>{
  for(const [w,h] of [[768,480],[1440,720],[2560,1000]]){
   const regular=chartGeometry(w,h,true,2,false);
   const fast=chartGeometry(w,h,true,2,true);
   expect(fast.priceBottom).toBeGreaterThan(regular.priceBottom);
   expect(fast.indicatorHeight).toBeLessThan(regular.indicatorHeight);
   expect(fast.volumeBottom-fast.priceBottom).toBeLessThan(regular.volumeBottom-regular.priceBottom);
   expect(fast.finalBottom-fast.volumeBottom).toBe(fast.indicatorHeight*2);
   expect(fast.priceBottom).toBeGreaterThan(132);
  }
  const minute=chartGeometry(1440,720,true,2,false);
  expect(minute).toEqual(chartGeometry(1440,720,true,2));
 });
it("allocates separate indicator panes without clipping price, volume or the time axis",()=>{
  for(const [w,h] of [[320,480],[1440,640],[2560,1000]]){
   const g=chartGeometry(w,h,true,2);
   expect(g.priceBottom).toBeGreaterThan(g.top+100);
   expect(g.volumeBottom).toBeGreaterThan(g.priceBottom);
   expect(g.finalBottom-g.volumeBottom).toBe(g.indicatorHeight*2);
   expect(g.finalBottom).toBeLessThan(h);
  }
});

describe("pannable chart history",()=>{
 it("drags even when all loaded bars fit, retaining spacing and honest blank space",()=>{
  const anchor=movePannableChartWindow(bars,null,240,-30);
  const view=pannableChartWindow(bars,anchor,240);
  expect(view.end).toBe(210);
  expect(view.leadingBlank).toBe(30);
  expect(view.slots).toBe(240);
  expect(view.bars).toEqual(bars.slice(0,210));
 });
 it("holds the historical view on new data and returns to latest",()=>{
  const anchor=movePannableChartWindow(bars,null,80,-20);
  const updated=[...bars,{...bars[0],timestamp:new Date(1700000240000).toISOString()}];
  expect(pannableChartWindow(updated,anchor,80)).toEqual(pannableChartWindow(bars,anchor,80));
  expect(movePannableChartWindow(updated,anchor,80,40)).toBeNull();
  expect(pannableChartWindow(bars,movePannableChartWindow(bars,null,240,-9999),240).bars).toEqual(bars.slice(0,1));
 });
});

it("overlays volume on the main price pane of a full workspace",()=>{
 const geometry=chartGeometry(750,520,true,0,false,true);
 expect(geometry.priceBottom).toBe(geometry.volumeBottom);
 expect(geometry.finalBottom).toBe(494);
});

import {futureChartWindow,latestChartViewport} from "./chart-viewport";
it("keeps requested minute slots stable as incoming history grows",()=>{
 const first={timestamp:"2026-12-06T12:00:00Z",open:1,high:1,low:1,close:1,volume:1};
 expect(futureChartWindow([first],latestChartViewport,100,true).slots).toBe(100);
 expect(futureChartWindow([first,{...first,timestamp:"2026-12-06T12:01:00Z"}],latestChartViewport,100,true).leadingBlank).toBe(98);
});
