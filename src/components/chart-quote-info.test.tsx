import {expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {ChartQuoteStrip} from "./chart-quote-info";
import {OverviewAreaChart} from "./overview-area-chart";
const now=Date.parse("2026-12-06T17:00:00Z"),quote={bid:46792,ask:46793,asOf:new Date(now).toISOString(),source:"Alpaca"};
it("renders bid, spread and ask as information only and removes stale quotes",()=>{
 const html=renderToStaticMarkup(<ChartQuoteStrip quote={quote} now={now}/>);
 expect(html).toContain("46,792.00");expect(html).toContain("46,793.00");expect(html).toContain("1.00");
 expect(html).not.toContain("<button");expect(renderToStaticMarkup(<ChartQuoteStrip quote={quote} now={now+15001}/>)).toBe("");
});
it("shades and segments the overview chart without replacing regular prices",()=>{
 const bars=["2026-12-04T20:58:00Z","2026-12-04T20:59:00Z","2026-12-04T21:01:00Z"].map((timestamp,i)=>({timestamp,open:12-i,high:12-i,low:12-i,close:12-i,volume:100}));
 const html=renderToStaticMarkup(<OverviewAreaChart symbol="CCTG" bars={bars} fullHref="/chart/CCTG" source="SIP" extendedHours/>);
 expect(html).toContain('data-session-band="extended"');expect(html).toContain('stroke="#8793a4"');
 expect(html).toContain('stroke="var(--radar-area-color)"');
});
it("labels real extended observations and pins a distant previous close without a dashed line",()=>{
 const bars=["2026-12-04T13:30:00Z","2026-12-04T15:30:00Z","2026-12-04T22:00:00Z"].map(timestamp=>({timestamp,open:100,high:101,low:99,close:100,volume:100}));
 const html=renderToStaticMarkup(<OverviewAreaChart symbol="NVDA" bars={bars} fullHref="/chart/NVDA" source="SIP" extendedHours previousClose={120} previousCloseDate="2026-12-03"/>);
 expect(html).toContain("Pre-market");expect(html).toContain("After hours");expect(html).toContain("Prev close (Thu) 120.00");expect(html).not.toContain('stroke-dasharray="4 4"');
 const near=renderToStaticMarkup(<OverviewAreaChart symbol="NVDA" bars={bars} fullHref="/chart/NVDA" source="SIP" previousClose={102}/>);
 expect(near).toContain('stroke-dasharray="4 4"');
});
