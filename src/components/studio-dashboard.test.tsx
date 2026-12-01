import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { StudioDashboardView, summarizePaperPortfolio, chartGeometry, sortResearchEvidence } from "./studio-dashboard";
import type { CompanyResearch, PerformanceEvidence, StudioSnapshot } from "../lib/studio/types";
import { createPortfolio, proposeOrder, approveOrder, updateMark } from "../lib/paper-portfolio";

const at = "2026-11-28T20:00:00Z";
const perf = (symbol: string): PerformanceEvidence => ({ symbol, status: "ok", source: "Alpaca IEX", asOf: "2026-11-27", retrievedAt: at, adjustmentMethod: "split", reason: null, latestClose: 125, returns: { "1d": 1.2, "1w": 3, "1m": 4, "3m": 9, "6m": 15, "1y": 25 }, points: [{date:"2026-01-02",close:100},{date:"2026-06-02",close:111},{date:"2026-11-27",close:125}], sma20: 124, sma50: 120, sma200: 110, volatility: 18, relativeVolume: 1.5 });
const company = (symbol: string, score: number | null, status: CompanyResearch["status"]): CompanyResearch => ({ symbol, name: `${symbol} Class A`, sector: "Technology", industry: "Software", performance: perf(symbol), fundamentals: {symbol, status: "ok", source: "SEC EDGAR", asOf:"2026-09-30", retrievedAt: at, financialHealth:"Healthy", valuation:"Mid-range multiple", financialScore: 80, growthScore:70, valuationScore:65, revenueGrowth:10, profitGrowth:12, freeCashFlow:1000, debtToAssets:15, pe:15, reasons:["Positive cash flow"], cautions:["Review competition"], coverage: 100}, status, score, reasons: ["Revenue is growing"], cautions:["Review competition"] });
const snapshot: StudioSnapshot = {generatedAt:at, market:{benchmark:"SPY",performance:perf("SPY"),regime:"Bullish trend",summary:"Price above long-term moving average.",breadth:75},companies:[company("LOW",70,"researched"),company("HIGH",90,"researched"),company("FLAG",99,"under-review"),company("MISS",null,"insufficient")],news:{status:"ok",source:"Alpaca News",retrievedAt:at,reason:null,items:[{id:"1",headline:"CEO transition reported",summary:"Company confirmed a transition.",publishedAt:at,source:"Provider",url:"https://example.com/report",symbols:["FLAG"],category:"leadership",material:true}]},summary:"One company needs review.",report:{title:"Research report",bullets:["Review market evidence."],status:"ready"},liveExecution:false};

describe("Research Studio display", () => {
  it("compares only rank-eligible research and isolates flagged or incomplete evidence", () => {
    const stale = company("STALE", 100, "researched");
    stale.performance.status = "stale";
    const result = sortResearchEvidence([...snapshot.companies, stale]);
    expect(result.ranked.map(c=>c.symbol)).toEqual(["HIGH","LOW"]);
    expect(result.attention.map(c=>c.symbol)).toEqual(["FLAG","MISS","STALE"]);
    const markup = renderToStaticMarkup(<StudioDashboardView snapshot={snapshot} state="ready" portfolio={null} onRefresh={()=>{}} refreshDisabled={false}/>);
    expect(markup).toContain("Market overview");
    expect(markup).toContain("Paper portfolio");
    expect(markup).toContain("SIMULATED");
    expect(markup.indexOf("My investment heatmap")).toBeLessThan(markup.indexOf("How companies compare"));
    expect(markup.indexOf("My investment overview")).toBeLessThan(markup.indexOf("Needs attention"));
    expect(markup.indexOf("Needs attention")).toBeLessThan(markup.indexOf("Market overview"));
    expect(markup.indexOf("Market overview")).toBeLessThan(markup.indexOf("How companies compare"));
    expect(markup).not.toContain("Your research summary");
    expect(markup).not.toContain("Latest developments");
    expect(markup).not.toContain("Daily report");
    expect(markup).toContain("Needs attention");
    expect(markup).not.toContain("Evidence highlights");
    expect(markup).not.toContain("Revenue is growing");
    expect(markup).not.toContain("<h3>Cautions</h3>");
    expect(markup).toContain('href="/stocks/HIGH#risks"');
    expect(markup).toContain("Under review");
    expect(markup).toContain("1Y price return");
    expect(markup).toContain("+25.0%");
    expect(markup).toContain("Alpaca IEX");
    expect(markup).toContain("Core research");
    expect(markup).not.toContain("not a recommendation");
  });
  it("renders matched portfolio cards and market period controls without a ticker strip", () => {
    const markup = renderToStaticMarkup(<StudioDashboardView snapshot={snapshot} state="ready" portfolio={null} onRefresh={()=>{}} refreshDisabled={false}/>);
    expect(markup).toContain("My investment overview");
    expect(markup).toContain("Paper portfolio");
    expect(markup).toContain("Paper portfolio not initialized");
    expect(markup).toContain('aria-label="Investment history period"');
    expect(markup).toContain('aria-label="Market chart period"');
    expect(markup).toContain('aria-pressed="true" title="1 month"');
    expect(markup).not.toContain("Tracked stocks and daily closing returns");
    expect(markup).not.toContain("News monitoring");
  });
  it("leaves data unavailable instead of rendering fabricated values or charts", () => {
    const markup = renderToStaticMarkup(<StudioDashboardView snapshot={null} state="error" portfolio={null} onRefresh={()=>{}} refreshDisabled={false}/>);
    expect(markup).toContain("Research data unavailable");
    expect(markup).toContain("Paper portfolio not initialized");
    expect(markup).not.toContain("$0.00");
    expect(markup).not.toContain("<polyline");
  });
  it("creates chart geometry only for valid chronological evidence", () => {
    expect(chartGeometry([], 100, 50)).toBeNull();
    expect(chartGeometry([{date:"2026-05-01",close:1}],100,50)).toBeNull();
    expect(chartGeometry([{date:"2026-05-02",close:12},{date:"2026-05-01",close:14}],100,50)).toBeNull();
    expect(chartGeometry([{date:"2026-02-31",close:12},{date:"2026-05-01",close:14}],100,50)).toBeNull();
    const chart=chartGeometry(perf("SPY").points,100,50);
    expect(chart?.line).toMatch(/^M/);
    expect(chart?.min).toBe(100);
    expect(chart?.max).toBe(125);
  });
  it("reuses validated manual ledger metrics instead of market price assumptions", () => {
    const ledger = createPortfolio(100000, at);
    if (!ledger.ok) throw new Error(ledger.error);
    const proposed = proposeOrder(ledger.value,{side:"buy",symbol:"EXEL",sector:"Healthcare",quantity:1,priceCents:5000,feeCents:0});
    if (!proposed.ok) throw new Error(proposed.error);
    const filled = approveOrder(ledger.value,proposed.value,at);
    if (!filled.ok) throw new Error(filled.error);
    const marked = updateMark(filled.value,"EXEL",6000,at);
    if (!marked.ok) throw new Error(marked.error);
    expect(summarizePaperPortfolio(marked.value)).toMatchObject({ equityCents:101000, gainCents:1000, returnPercent:1, symbols:["EXEL"] });
  });
});

it("renders all eligible rankings and separates every unscored profile",()=>{
 const scored=Array.from({length:20},(_,i)=>company("R"+i,100-i,"researched"));
 const unknown=Array.from({length:20},(_,i)=>company("U"+i,null,"insufficient"));
 const expanded={...snapshot,companies:[...unknown,...scored.reverse()],discovery:{sampleDate:"2026-11-28",asOf:"2026-11-27",sampled:40,selected:20,reason:null}};
 const markup=renderToStaticMarkup(<StudioDashboardView snapshot={expanded} state="ready" portfolio={null} onRefresh={()=>{}} refreshDisabled={false}/>);
 const section=markup.split('aria-labelledby="studio-shortlist"')[1].split('</section>')[0];
 const ranked=section.split('<details')[0];
 const discovered=section.split('<details')[1];
 expect(ranked).toContain("20/40");
 expect(ranked).toContain("Research profile R19");
 expect(ranked.indexOf("Research profile R0")).toBeLessThan(ranked.indexOf("Research profile R19"));
 expect(ranked).not.toContain("Research profile U0");
 expect(discovered).toContain("Research profile U19");
});
