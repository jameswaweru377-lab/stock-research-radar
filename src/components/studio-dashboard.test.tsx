import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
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
    const limited: CompanyResearch["methodology"] = {
      version:"durable-v2.2",components:{financialHealth:80,growth:80,valuation:50,trend:80,risk:80},
      forwardEvidence:"unassessed",catalysts:[],confidence:"limited",
    };
    const view = {...snapshot,companies:snapshot.companies.map(c=>c.symbol==="HIGH"?{...c,methodology:limited}:c)};
    const markup = renderToStaticMarkup(<StudioDashboardView snapshot={view} state="ready" portfolio={null} onRefresh={()=>{}} refreshDisabled={false}/>);
    expect(markup).toContain("Market overview");
    expect(markup.indexOf("Investment Heatmap")).toBeLessThan(markup.indexOf("How companies compare"));
    expect(markup.indexOf("My investment overview")).toBeLessThan(markup.indexOf("Needs attention"));
    expect(markup.indexOf("Research Shortlist")).toBeLessThan(markup.indexOf("How companies compare"));
    expect(markup.indexOf("How companies compare")).toBeLessThan(markup.indexOf("Market overview"));
    expect(markup.indexOf("Market overview")).toBeLessThan(markup.indexOf("Needs attention"));
    expect(markup.indexOf("Research Shortlist")).toBeLessThan(markup.indexOf("How companies compare"));
    expect(markup.indexOf("How companies compare")).toBeLessThan(markup.indexOf("Market overview"));
    expect(markup).not.toContain("Research shortlist heatmap");
    expect(markup).not.toContain("Your research summary");
    expect(markup).not.toContain("Latest developments");
    expect(markup).not.toContain("Daily report");
    expect(markup).toContain("Needs attention");
    expect(markup).not.toContain("Evidence highlights");
    expect(markup).toContain("Revenue is growing");
    expect(markup).not.toContain("<h3>Cautions</h3>");
    expect(markup).not.toContain('href="/stocks/HIGH#risks"');
    expect(markup).not.toContain("View evidence");
    const row = markup.split('aria-label="Research profile HIGH"')[1].split("</tr>")[0];
    expect(row).toContain("Healthy");
    expect(row).toContain("Rank 1 · 90/100");
    expect(row).not.toContain(">Valuation<");
    expect(row).not.toContain("AI review");
    expect(markup.indexOf("My investment overview")).toBeLessThan(markup.indexOf("Paper Portfolio"));
    expect(markup.indexOf("Paper Portfolio")).toBeLessThan(markup.indexOf("Investment Heatmap"));
    expect(markup.indexOf("Investment Heatmap")).toBeLessThan(markup.indexOf("Research Shortlist"));
    expect(markup).toContain("Under review");
    expect(markup).toContain("Last session: +1.2%");
    expect(markup).toContain("Financial Health");
    expect(markup).toContain("Research Note");
    expect(markup).toContain("<table");
    expect(markup).toContain("Alpaca IEX");
    expect(markup).toContain("View all");
    expect(markup).toContain("not a buy recommendation");
    expect(markup).toContain("Today’s US session");
    expect(markup).toContain("Current-session price unavailable");
  });
  it("shows a negative current EXEL move separately from a positive completed session",()=>{
    const exel=company("EXEL",90,"researched");
    const markup=renderToStaticMarkup(<StudioDashboardView snapshot={{...snapshot,companies:[exel]}} state="ready" portfolio={null} refreshDisabled={false} onRefresh={()=>{}} quotes={{EXEL:{price:66.55,previousClose:67.62,changePercent:-1.58237,asOf:"2026-11-30T16:40:22.000Z",previousCloseAsOf:"2026-11-27T05:00:00Z"}}}/>);
    expect(markup).toContain("Today’s US session");
    expect(markup).toContain("-1.6%");
    expect(markup).toContain("+1.2%");
    expect(markup).toContain("Last session");
    expect(markup).toContain("27 Nov 2026");
    expect(markup).toContain("not a buy recommendation");
  });
  it("renders the compact overview hierarchy and market period controls without a ticker strip", () => {
    const markup = renderToStaticMarkup(<StudioDashboardView snapshot={snapshot} state="ready" portfolio={null} onRefresh={()=>{}} refreshDisabled={false}/>);
    expect(markup).toContain("Overview");
    expect(markup).toContain("My investment overview");
    expect(markup).toContain("Paper Portfolio");
    expect(markup).toContain("Investment Heatmap");
    expect(markup).toContain("Research Shortlist");
    expect(markup).toContain("Needs attention");
    expect(markup).toContain("Market overview");
    expect(markup).toContain("How companies compare");
    expect(markup.indexOf("Investment Heatmap")).toBeLessThan(markup.indexOf("Research Shortlist"));
    expect(markup.indexOf("Research Shortlist")).toBeLessThan(markup.indexOf("How companies compare"));
    expect(markup.indexOf("How companies compare")).toBeLessThan(markup.indexOf("Market overview"));
    expect(markup.indexOf("Market overview")).toBeLessThan(markup.indexOf("Needs attention"));
    expect(markup.indexOf("Research Shortlist")).toBeLessThan(markup.indexOf("How companies compare"));
    expect(markup.indexOf("How companies compare")).toBeLessThan(markup.indexOf("Market overview"));
    expect(markup).not.toContain("Tracked stocks and today’s US session returns");
    expect(markup).toContain('aria-label="Market chart period"');
    expect(markup).toContain('aria-pressed="true" title="1 completed session"');
    expect(markup).not.toContain("News monitoring");
  });
  it("leaves data unavailable instead of rendering fabricated values or charts", () => {
    const markup = renderToStaticMarkup(<StudioDashboardView snapshot={null} state="error" portfolio={null} onRefresh={()=>{}} refreshDisabled={false}/>);
    expect(markup).toContain("Research data unavailable");
    expect(markup).toContain("No paper portfolio yet");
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
 const ranked=section.split('id="unranked-research"')[0];
 const discovered=section.split('id="unranked-research"')[1];
 expect(ranked).toContain("20/40");
 expect(ranked).toContain("Research profile R4");
 expect(ranked).toContain("Research profile R5");
 expect(ranked).toContain("Research profile R19");
 expect(ranked).toContain("View all");
 expect(ranked.indexOf("Research profile R0")).toBeLessThan(ranked.indexOf("Research profile R4"));
 expect(ranked).not.toContain("Research profile U0");
 expect(discovered).toContain("Research profile U19");
});

it("keeps unranked evidence collapsed when no company qualifies and separates market scanning from financial screening",()=>{
 const insufficient={...snapshot,companies:[company("WAIT",null,"insufficient")],discovery:{sampleDate:"2026-11-30",asOf:"2026-11-27",sampled:7654,selected:20,reason:null,issuerScreen:{issuers:7400,attempted:200,verified:39,incomplete:106,unsupported:42,unavailable:13,pending:7200,lastAttemptAt:"2026-11-30T08:01:41Z"}}};
 const markup=renderToStaticMarkup(<StudioDashboardView snapshot={insufficient} state="ready" portfolio={null} onRefresh={()=>{}} refreshDisabled={false}/>);
 expect(markup).toContain("7,654 listings scanned");
 expect(markup).toContain("200 of 7,400 issuers financially screened");
 expect(markup).toContain("39 verified");
 expect(markup).toContain("0/40 ranked");
 expect(markup).toMatch(/<details[^>]*id="unranked-research"[^>]*>/);
 expect(markup).not.toMatch(/<details(?=[^>]*id="unranked-research")[^>]*\sopen(?:=|\s|>)/);
 expect(markup).toContain("No company currently meets all evidence requirements");
});

it("shows an initialized paper balance and a single genuine chart observation above the shortlist",()=>{
 const ledger=createPortfolio(13000000,at);
 if(!ledger.ok)throw Error(ledger.error);
 const markup=renderToStaticMarkup(<StudioDashboardView snapshot={null} state="ready" portfolio={summarizePaperPortfolio(ledger.value)} refreshDisabled={false} onRefresh={()=>{}}/>);
 expect(markup).toContain("130,000");
 expect(markup).toContain("one observation");
 expect(markup).toContain("No trend yet");
 expect(markup.indexOf("Paper Portfolio")).toBeLessThan(markup.indexOf("Research Shortlist"));
});


it("renders current paper valuations and today's profit on the overview independently of saved marks",()=>{
 const ledger=createPortfolio(100000,"2026-11-27T16:00:00.000Z");
 if(!ledger.ok)throw Error(ledger.error);
 const p=proposeOrder(ledger.value,{symbol:"AAPL",side:"buy",sector:"Technology",quantity:0.4,priceCents:35000,feeCents:0});
 if(!p.ok)throw Error(p.error);
 const fill=approveOrder(ledger.value,p.value,"2026-11-27T16:00:00.000Z");
 if(!fill.ok)throw Error(fill.error);
 const reading={equityCents:100400,gainCents:400,returnPercent:0.4,dayChangeCents:400,dayReturnPercent:0.4,at:"2026-11-30T17:20:00.000Z",kind:"current" as const};
 const value={...reading,marketValueCents:14400,startingCents:100000,dayBaseCents:100000,covered:1,total:1,positions:[],checkedAt:reading.at,sessionOpen:true};
 const markup=renderToStaticMarkup(<StudioDashboardView snapshot={null} state="ready" portfolio={summarizePaperPortfolio(fill.value)} paperMarket={{display:reading,value,points:[{date:reading.at,value:1004}]}} refreshDisabled={false} onRefresh={()=>{}}/>);
 expect(markup).toContain("Current equity");
 expect(markup).toContain("$1,004.00");
 expect(markup).toContain("Today’s US session");
 expect(markup).toContain("Observed paper equity this US session");
 expect(markup.indexOf("Observed paper equity this US session")).toBeLessThan(markup.indexOf("Paper portfolio history period"));
 expect(markup).toMatch(/aria-label="Paper portfolio history period"[^>]*><button[^>]*aria-pressed="true"[^>]*>1D<\/button>/);
 expect(markup).toContain(">1W</button>");
});

it("makes the investment heatmap span the full width below both portfolio cards",()=>{
 const css=readFileSync(new URL("./studio-dashboard.module.css",import.meta.url),"utf8");
 const rule=css.match(/\.investmentHeatmap\s*\{([^}]*)\}/);
 expect(rule?.[1]).toMatch(/grid-column:\s*1\s*\/\s*-1/);
});
