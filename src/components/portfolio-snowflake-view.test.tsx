import {renderToStaticMarkup} from "react-dom/server";
import {beforeEach,expect,it,vi} from "vitest";
import {PortfolioSnowflake,snowflakeViewForKey} from "./portfolio-snowflake";
import {parseRows} from "@/lib/personal-holdings";

const view=vi.hoisted(()=>({tab:"chart" as "chart"|"breakdown"|"evidence",axis:"value" as "value"|"growth",complete:false,request:"success" as "pending"|"success"|"failed"}));
const snapshot={day:"2026-12-18",rows:parseRows("Demo,DEMOA,1,60\nDemo,DEMOB,1,40")};
vi.mock("react",async importOriginal=>{
 const react=await importOriginal<typeof import("react")>();
 return {...react,useState:(initial:unknown)=>react.useState(initial==="chart"?view.tab:initial==="value"?view.axis:initial===null?(view.request==="pending"?null:{
  key:"DEMOA,DEMOB",retry:0,evidence:view.request==="failed"?null:{session:"2026-12-18",generatedAt:"2026-12-19T00:00:00Z",source:"Fixture source",
   issuers:{DEMOA:{issuer:"a",value:view.complete?70:null,growth:80,profitability:62,health:64},
    DEMOB:{issuer:"b",value:95,growth:70,profitability:70,health:55}},
   growthFilings:{DEMOA:{years:1,changePercent:10,sourceUrl:"https://www.sec.gov/example",latestEnd:"2025-12-31",priorEnd:"2024-12-31",filed:"2026-02-12",longYear:false}},
  },
 }):initial)};
});
beforeEach(()=>{view.tab="chart";view.axis="value";view.complete=false;view.request="success";});

it("defaults to the chart and fills only adjacent verified measures when Value is unavailable",()=>{
 const html=renderToStaticMarkup(<PortfolioSnowflake snapshot={snapshot}/>);
 expect(html).toContain('aria-label="Portfolio Snowflake view"');
 expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Snowflake<\/button>/);
 expect(html).toMatch(/<path[^>]+class="[^"]*coveredArea[^"]*"[^>]+d="(?:M [^"]*? Z ){2}M [^"]*? Z"/);
 expect(html).not.toMatch(/<polygon[^>]+class="[^"]*_fill_/);
 expect(html).toMatch(/<circle[^>]+class="[^"]*unknown/);
 expect(html).toContain("Hollow markers mean unavailable");
});

it("fills the full polygon only when every score is available",()=>{
 view.complete=true;
 const html=renderToStaticMarkup(<PortfolioSnowflake snapshot={snapshot}/>);
 expect(html.match(/<line[^>]+class="[^"]*spoke[^"]*"[^>]*>/g)).toHaveLength(5);
 expect(html).not.toMatch(/<line[^>]+data-selected=/);
 expect(html).toMatch(/<polygon[^>]+class="[^"]*_fill_/);
 expect(html).not.toMatch(/<path[^>]+class="[^"]*coveredArea/);
 expect(html).not.toMatch(/<circle[^>]+class="[^"]*unknown/);
});

it("shows separate actual scores and evidence coverage, without calling a missing axis 100",()=>{
 view.tab="breakdown";
 const html=renderToStaticMarkup(<PortfolioSnowflake snapshot={snapshot}/>);
 expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Breakdown<\/button>/);
 expect(html).toContain("Key takeaways");
 expect(html).toContain("4 of 5 measures have enough evidence to score.");
 expect(html).toContain("Reported growth: 76/100");
 expect(html).toContain("Value · 40% covered");
 expect(html).toContain("Unavailable");
 expect(html).not.toContain("How each holding scored");
 // Holdings appear only in the plain-language notes; the full per-holding list stays on the evidence tab.
 expect(html).toContain("What this means for you");
 expect(html).toContain("Fastest growth: DEMOA (80). Slowest: DEMOB (70).");
 expect(html).not.toContain("What this means for you</h4><p>Your companies are cheaper");
 expect(html).not.toContain("Value: 100/100");
});

it("does not display coverage, gaps or scores before evidence arrives",()=>{
 view.request="pending";
 const html=renderToStaticMarkup(<PortfolioSnowflake snapshot={snapshot}/>);
 expect(html).toContain("Checking coverage");
 expect(html).not.toContain("0% covered");
 expect(html).not.toContain("Why unavailable?");
 expect(html).not.toContain("Snowflake measures");
});

it("reports a completed request failure once without inventing coverage",()=>{
 view.request="failed";
 const html=renderToStaticMarkup(<PortfolioSnowflake snapshot={snapshot}/>);
 expect(html).toContain("Current evidence is unavailable");
 expect(html).toContain("Try again");
 expect(html).not.toContain("0% covered");
 expect(html).not.toContain("Why unavailable?");
});

it("keeps the chart focused on the selected measure and leaves detailed evidence to the third tab",()=>{
 view.complete=true;
 view.axis="growth";
 const html=renderToStaticMarkup(<PortfolioSnowflake snapshot={snapshot}/>);
 expect(html).toMatch(/>Snowflake<\/button>.*>Breakdown<\/button>.*>Holdings &amp; evidence<\/button>/);
 expect(html).toContain("Average yearly change in reported sales");
 expect(html).not.toContain("How each holding scored");
 expect(html).not.toContain("Annual filings used for growth");
 expect(html).not.toContain("Data and limits");
});

it("shows the selected measure's scores and verified filing details in Holdings & evidence",()=>{
 view.tab="evidence";
 view.axis="growth";
 const html=renderToStaticMarkup(<PortfolioSnowflake snapshot={snapshot}/>);
 expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Holdings &amp; evidence<\/button>/);
 expect(html).toMatch(/aria-pressed="true"[^>]*><span>Reported growth<\/span>/);
 expect(html).toContain("How each holding scored (2)");
 expect(html).toContain("DEMOA");
 expect(html).toContain("Each share is that holding’s part");
 expect(html).toContain("Annual filings used for growth");
 expect(html).toContain('href="https://www.sec.gov/example"');
 expect(html).toContain("Data and limits");
 expect(html).not.toContain("Key takeaways");
 expect(html).not.toContain("<svg");
});

it("shows coverage gaps without turning an unavailable measure into a zero score",()=>{
 view.tab="evidence";
 const html=renderToStaticMarkup(<PortfolioSnowflake snapshot={snapshot}/>);
 expect(html).toContain("Why unavailable?");
 expect(html).toContain("Value coverage gaps");
 expect(html).toContain("A score needs evidence for at least 60%");
 expect(html).not.toContain("How each holding scored");
});

it("navigates all four tabs with wraparound and first/last shortcuts",()=>{
 expect(snowflakeViewForKey("chart","ArrowRight")).toBe("breakdown");
 expect(snowflakeViewForKey("breakdown","ArrowRight")).toBe("low");
 expect(snowflakeViewForKey("low","ArrowRight")).toBe("evidence");
 expect(snowflakeViewForKey("evidence","ArrowRight")).toBe("chart");
 expect(snowflakeViewForKey("chart","ArrowLeft")).toBe("evidence");
 expect(snowflakeViewForKey("evidence","ArrowLeft")).toBe("low");
 expect(snowflakeViewForKey("chart","End")).toBe("evidence");
 expect(snowflakeViewForKey("evidence","Home")).toBe("chart");
 expect(snowflakeViewForKey("evidence","Tab")).toBeNull();
});
