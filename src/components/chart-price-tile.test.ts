import {expect,it} from "vitest";
import {ChartPriceTile,regularTileQuote,tileReading} from "./chart-price-tile";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {normalizeAlpacaSnapshots} from "../lib/market/alpaca";

const close={price:100,changePercent:2};
const reading={price:0.68,change:-24.44,source:"Alpaca IEX snapshot",asOf:"2026-12-21T15:03:00Z"};
it("uses the regular-session trade and comparable return as a pair, not the plotted bar and SIP close",()=>{
 expect(tileReading({close:0.70},{price:0.58,changePercent:-50},"regular",reading))
  .toMatchObject({price:0.68,change:-24.44,since:"vs prior close"});
});
it("shows the chart observation but not a regular-session change without a comparable trade and reference",()=>{
 expect(tileReading({close:108},close,"regular")).toEqual({price:108,change:null,since:""});
 expect(tileReading(undefined,close,"regular")).toEqual({price:100,change:null,since:""});
 expect(tileReading(undefined,undefined,"regular").price).toBeNull();
});
it("keeps a verified trade price without a percentage when its previous close is missing",()=>{
 expect(tileReading({close:108},close,"regular",{...reading,change:null}))
  .toMatchObject({price:0.68,change:null,since:""});
});
it("preserves the distinct pre-market, after-hours, overnight and completed-day readings",()=>{
 for(const state of ["pre-market","after-hours","overnight"] as const){
  expect(tileReading({close:99},close,state)).toMatchObject({price:99,change:expect.closeTo(-1),since:"since the close"});
 }
 expect(tileReading({close:99},close,"closed")).toEqual({price:100,change:2,since:"on the last day"});
});

const now=new Date("2026-12-21T15:04:00Z");
const prevAt="2026-12-18T05:00:00Z";
const candle=(c:number,t:string)=>({o:c,h:c,l:c,c,v:10,t});
function fixture(feed:"iex"|"delayed_sip"="iex",previousAt=prevAt){
 const asOf=feed==="iex"?"2026-12-21T15:03:00Z":"2026-12-21T14:46:00Z";
 return normalizeAlpacaSnapshots({FAKE:{
  latestTrade:{p:0.68,t:asOf,s:10},dailyBar:candle(0.68,"2026-12-21T05:00:00Z"),prevDailyBar:candle(0.9,previousAt),
 }},now,feed).FAKE;
}
it.each([["iex","Alpaca IEX snapshot"],["delayed_sip","Alpaca consolidated delayed SIP snapshot"]] as const)("verifies the regular %s pair and keeps its own timestamp", (feed,source)=>{
 const input=fixture(feed);
 expect(regularTileQuote(input,"FAKE",now)).toEqual({price:0.68,change:expect.closeTo(-24.44,2),asOf:input.asOf,source});
});
it("withholds regular moves for old or unconfirmed baselines and does not present a stale trade as current",()=>{
 const q=fixture();
 expect(regularTileQuote(fixture("iex","2026-12-17T05:00:00Z"),"FAKE",now)?.change).toBeNull();
 expect(regularTileQuote({...q,previousClose:0.58},"FAKE",now)?.change).toBeNull();
 expect(regularTileQuote({...q,marketEvidence:{...q.marketEvidence!,previousDailyBar:null}},"FAKE",now)?.change).toBeNull();
 expect(regularTileQuote({...q,marketEvidence:undefined},"FAKE",now)).toBeNull();
 expect(regularTileQuote({...q,priceKind:"indicative-midpoint"},"FAKE",now)).toBeNull();
 expect(regularTileQuote(q,"FAKE",new Date("2026-12-21T15:19:01Z"))).toBeNull();
 expect(regularTileQuote(q,"OTHER",now)).toBeNull();
});

it("labels the displayed verified feed and time, and distinguishes a chart-value fallback",()=>{
 const last={timestamp:"2026-12-18T20:58:00Z",open:0.7,high:0.7,low:0.7,close:0.7,volume:5};
 const props={symbol:"FAKE",session:"regular" as const,now:now.valueOf(),bidAsk:null,status:"Fixture",last};
 const matching=renderToStaticMarkup(createElement(ChartPriceTile,{...props,regular:regularTileQuote(fixture(),"FAKE",now)}));
 expect(matching).toContain("−24.4% vs prior close");
 expect(matching).toContain("Alpaca IEX snapshot · 21 Dec, 18:03 EAT");
 const missing=renderToStaticMarkup(createElement(ChartPriceTile,props));
 expect(missing).toContain("Last chart candle · 18 Dec, 23:58 EAT · Change unavailable");
 expect(missing).not.toContain("% vs prior close");
});
