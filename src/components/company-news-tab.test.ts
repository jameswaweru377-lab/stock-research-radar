import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {expect,it} from "vitest";
import {CompanyNewsContent} from "./company-news-tab";
import type {CompanyHeadline,CompanyNewsResult} from "../lib/studio/company-news";

const item=(over:Partial<CompanyHeadline>={}):CompanyHeadline=>({
 headline:"Company reports results",publisher:"Wire",publishedAt:"2026-12-18T14:31:00Z",url:"https://example.com/story",
 providers:["Alpaca"],review:true,unconfirmed:false,priority:"high",eventLabel:"Financial results or outlook",...over,
});
const result=(items:CompanyHeadline[],over:Partial<CompanyNewsResult>={}):CompanyNewsResult=>({
 symbol:"NVDA",items,alpaca:{status:"ok",retrievedAt:null},finnhub:{status:"empty",retrievedAt:null},...over,
});
const render=(data:CompanyNewsResult)=>renderToStaticMarkup(createElement(CompanyNewsContent,{data}));

it("renders the featured story and secondary cards in feed order with real counts and flags",()=>{
 const html=render(result([
  item({headline:"Newest high-impact story",eventLabel:"Regulatory development"}),
  item({headline:"Second high-impact story",publishedAt:"2026-12-17T19:01:00Z",review:false,unconfirmed:true,url:null}),
  item({headline:"Moderate report",priority:"moderate",review:false,providers:["Finnhub"],relatedLinks:[{publisher:"Another wire",url:"https://example.com/related"}]}),
 ]));
 expect(html).toContain("2 high-impact reports");
 expect(html).toContain("3 reports · ");
 expect(html).toContain("1 flagged for review");
 expect(html.match(/data-featured="true"/g)).toHaveLength(1);
 expect(html.match(/data-priority="high"/g)).toHaveLength(2);
 expect(html).toContain('data-priority="moderate"');
 expect(html).toContain("Association unconfirmed");
 expect(html).toContain("17:31");
 expect(html).toContain("https://example.com/related");
 expect(html).toContain("Potential impact, not a verified price reaction.");
 expect(html.indexOf("Newest high-impact story")).toBeLessThan(html.indexOf("Second high-impact story"));
 expect(html.indexOf("Second high-impact story")).toBeLessThan(html.indexOf("Moderate report"));
 expect(html).toContain('target="_blank"');
 expect(html).toContain('rel="noreferrer"');
});
it("does not label moderate-only coverage high-impact or invent a review count",()=>{
 const html=render(result([item({priority:"moderate",review:false,url:null})],{finnhub:{status:"quota",retrievedAt:null}}));
 expect(html).toContain("1 report");
 expect(html).not.toContain("high-impact report");
 expect(html).not.toContain("flagged for review");
 expect(html).toContain("Limited coverage");
 expect(html).toContain("Some news coverage unavailable");
 expect(html).toContain("Finnhub: Quota unavailable");
 expect(html).not.toContain('href="https://example.com/story"');
});
it("keeps honest empty coverage and provider disclosure",()=>{
 const html=render(result([],{alpaca:{status:"empty",retrievedAt:null}}));
 expect(html).toContain("No recent company headlines in either covered feed.");
 expect(html).toContain("Coverage details");
 expect(html).not.toContain("company-news-item");
 expect(html).not.toContain("company-news-count");
});
