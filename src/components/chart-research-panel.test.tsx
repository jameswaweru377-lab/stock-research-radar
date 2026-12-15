import { describe,expect,it } from "vitest";
import { visibleWatchSymbols } from "./chart-research-panel";
import { periodReturn } from "./symbol-research";
describe("bounded research panel",()=>{
 it("includes only explicitly saved symbols on the requested page",()=>{
  const symbols=Array.from({length:60},(_,i)=>"S"+i);
  const visible=visibleWatchSymbols("NVDA",symbols,1);
  expect(visible).toHaveLength(10);
  expect(visible).not.toContain("NVDA");
  expect(visible).not.toContain("SPY");
  expect(visible).toContain("S10");
  expect(visible).toContain("S19");
  expect(visible).not.toContain("S20");
  expect(visible).not.toContain("S0");
 });
 it("does not invent historical performance without sufficient history",()=>{
  expect(periodReturn([],"1M")).toBeNull();
 });
});

import { renderToStaticMarkup } from "react-dom/server";
import { ChartResearchPanel } from "./chart-research-panel";
import { listingDisplayQuote } from "../lib/market/display-quote";
it("renders stock quote spread and volume without inventing a day range",()=>{
 const quote=listingDisplayQuote("NVDA",{date:"2026-12-04",close:138.81,change:-7.81,volume:345830000,relativeVolume:1.2})!;
 const html=renderToStaticMarkup(<ChartResearchPanel panel="details" symbol="NVDA" watchlist={[]} page={0} setPage={()=>{}} quotes={{NVDA:quote}} onClose={()=>{}} width={320} setWidth={()=>{}} now={Date.parse("2026-12-06T12:00:00Z")} stockBidAsk={{bid:138.8,ask:138.82,asOf:"2026-12-04T21:00:00Z"}}/>);
 expect(html).toContain("138.80 × 138.82");
 expect(html).toContain(">0.02</dd>");
 expect(html).toContain("Quote data");
 expect(html).toContain("345.83M");
 expect(html).toContain("Day range");
 expect(html).not.toContain("Key stats");
 expect(html).not.toContain('role="img" aria-label="Day range');
 expect(html).not.toContain("Before you buy");
 expect(html).not.toContain("Stock Copilot");
 expect(html).not.toContain("Performance");
});

import {WatchQuotePrice} from "./chart-research-panel";
it("shows a skeleton only while the quote request is pending",()=>{
 expect(renderToStaticMarkup(<WatchQuotePrice loading/>)).toContain("Loading quote");
 expect(renderToStaticMarkup(<WatchQuotePrice loading={false}/>)).toContain("Unavailable");
 expect(renderToStaticMarkup(<WatchQuotePrice loading quote={listingDisplayQuote("NVDA",{date:"2026-12-04",close:138.81,change:-7.81,volume:345830000,relativeVolume:1.2})!}/>)).toContain("138.81");
});
it("renders only the active panel and keeps stock Copilot off crypto",()=>{
 const props={watchlist:[],page:0,setPage:()=>{},quotes:{},onClose:()=>{},width:320,setWidth:()=>{},now:Date.parse("2026-12-06T12:00:00Z")};
 const risk=renderToStaticMarkup(<ChartResearchPanel {...props} panel="risk" symbol="NVDA"/>);
 expect(risk).toContain("Before you buy");
 expect(risk).not.toContain("Day range");
 const watchlist=renderToStaticMarkup(<ChartResearchPanel {...props} panel="watchlist" symbol="NVDA" watchlist={["MSFT"]}/>);
 expect(watchlist).toContain('href="/chart/MSFT"');
 expect(watchlist).not.toContain('href="/chart/NVDA"');
 const crypto=renderToStaticMarkup(<ChartResearchPanel {...props} panel="copilot" symbol="BTC/USD"/>);
 expect(crypto).toContain("Stock Copilot covers US stocks.");
 expect(crypto).not.toContain("Open co-pilot");
});
