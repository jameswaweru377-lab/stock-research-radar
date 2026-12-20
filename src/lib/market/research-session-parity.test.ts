import { expect, it } from "vitest";
import { normalizeSipMarketMovers } from "./alpaca-movers";
import { listingDisplayQuote } from "./display-quote";
import { displaySessionChange, formatSessionChange } from "./display-session-change";

it("shows the same move when Movers, company, and chart use the same SIP observation and reference close", () => {
 const at = "2026-12-18T20:59:00Z";
 const movers = normalizeSipMarketMovers({
  market_type: "stocks", last_updated: at, losers: [],
  gainers: [{symbol:"NVDA",price:141.22,change:3.45,percent_change:2.50}],
 }, new Date("2026-12-18T21:00:00Z"));
 const company = listingDisplayQuote("NVDA",{date:"2026-12-18",close:141.22,change:(141.22/137.77-1)*100,volume:0,relativeVolume:null});
 const reference = {asOf:at,feed:"delayed_sip",previousClose:137.77,previousCloseAsOf:"2026-12-17T05:00:00Z"};
 const chart = displaySessionChange(141.22,at,"delayed_sip",reference);
 expect(movers).toMatchObject({ status:"ok", sessionDate:"2026-12-18", feed:"SIP" });
 expect([movers.gainers[0]?.percentChange,company?.changePercent,chart?.percent].map(formatSessionChange))
  .toEqual(["+2.50%","+2.50%","+2.50%"]);
 expect(displaySessionChange(141.22,at,"iex",reference)).toBeNull();
 expect(displaySessionChange(141.22,at,"delayed_sip",{...reference,previousCloseAsOf:"2026-12-16T05:00:00Z"})).toBeNull();
});
