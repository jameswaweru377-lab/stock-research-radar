import {renderToStaticMarkup} from "react-dom/server";
import {beforeEach,expect,it,vi} from "vitest";
import {PortfolioSnowflake} from "./portfolio-snowflake";
import {parseRows} from "@/lib/personal-holdings";

const view=vi.hoisted(()=>({tab:"chart" as "chart"|"breakdown",complete:false,request:"success" as "pending"|"success"|"failed"}));
const snapshot={day:"2026-12-18",rows:parseRows("Demo,DEMOA,1,60\nDemo,DEMOB,1,40")};
vi.mock("react",async importOriginal=>{
 const react=await importOriginal<typeof import("react")>();
 return {...react,useState:(initial:unknown)=>react.useState(initial==="chart"?view.tab:initial===null?(view.request==="pending"?null:{
  key:"DEMOA,DEMOB",retry:0,evidence:view.request==="failed"?null:{session:"2026-12-18",generatedAt:"2026-12-19T00:00:00Z",source:"Fixture source",
   issuers:{DEMOA:{issuer:"a",value:view.complete?70:null,growth:80,profitability:62,health:64},
    DEMOB:{issuer:"b",value:95,growth:70,profitability:70,health:55}},
  },
 }):initial)};
});
beforeEach(()=>{view.tab="chart";view.complete=false;view.request="success";});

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
 expect(html).toMatch(/How each holding scored \(\d+\) for Reported growth/);
 expect(html).toContain("of recorded value");
 expect(html).toContain("DEMOA");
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
