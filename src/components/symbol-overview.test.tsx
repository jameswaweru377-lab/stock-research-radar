import { describe,it,expect } from "vitest";
import { financialSeries,seasonalSeries } from "./symbol-overview";
import type { ChartBar } from "../lib/market/chart-intervals";
const bar=(timestamp:string,close:number):ChartBar=>({timestamp,close,open:close,high:close,low:close,volume:1});
describe("symbol overview evidence",()=>{
 it("never substitutes missing financial periods",()=>expect(financialSeries({},false)).toEqual([]));
 it("omits incomplete calendar-year starts and normalizes observed January closes",()=>{
 const rows=seasonalSeries([bar("2024-06-01",100),bar("2024-12-31",200),bar("2025-01-03",100),bar("2025-03-03",110)]);
 expect(rows.map(r=>r.year)).toEqual(["2025"]);expect(rows[0].points[1].change).toBeCloseTo(10);
 });
});

import {renderToStaticMarkup} from "react-dom/server";
import {SymbolOverview} from "./symbol-overview";
import {listingDisplayQuote} from "../lib/market/display-quote";
it("renders the SIP price and snapshot peers on the initial server markup without a client fetch",()=>{
 const session={date:"2026-12-04",close:138.81,change:-7.81,volume:345830000,relativeVolume:1.2};
 const html=renderToStaticMarkup(<SymbolOverview symbol="NVDA" initialQuote={listingDisplayQuote("NVDA",session)} listing={{symbol:"NVDA",name:"NVIDIA Corporation",exchange:"Nasdaq",sector:"Technology",session}} peerData={{session:session.date,peers:[{symbol:"AMD",name:"AMD",exchange:"Nasdaq",sector:"Technology",session:{...session,close:124}}]}}/>);
 expect(html).toContain("138.81");expect(html).toContain("−7.81%");expect(html).toContain('href="/stocks/AMD"');expect(html).toContain('href="/chart/NVDA"');expect(html).not.toContain('No completed SIP quote available.');
});
import {peerBasisLabel} from "./symbol-overview";
it("says whether Similar companies share the SEC industry or only the broad sector",()=>{
 expect(peerBasisLabel({basis:"industry",industry:"Computer Storage Devices"})).toBe("Same SEC industry: Computer Storage Devices");
 expect(peerBasisLabel({basis:"sector"})).toBe("Same sector");
 expect(peerBasisLabel({})).toBe("Same sector");
 expect(peerBasisLabel({basis:"industry"})).toBe("Same sector");
});

it("opens the requested Financials tab on the first render while filings load",()=>{
 const html=renderToStaticMarkup(<SymbolOverview symbol="NVDA" initialTab="financials"/>);
 expect(html).toContain('id="company-research"');
 expect(html).toMatch(/aria-pressed="true">Financials<\/button>/);
 expect(html).toContain("Loading financials");
});
