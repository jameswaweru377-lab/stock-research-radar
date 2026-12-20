import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CompanyNewsContent } from "./company-news-tab";
import type { CompanyHeadline, CompanyNewsResult } from "../lib/studio/company-news";

const story=(overrides:Partial<CompanyHeadline>={}):CompanyHeadline=>({
 headline:"Latest company update",publisher:"Example Wire",publishedAt:"2026-12-19T21:01:00Z",
 priority:"high",eventLabel:"Financial results or outlook",url:"https://example.com/news",providers:["Finnhub"],review:false,unconfirmed:false,...overrides,
});
const result=(items:CompanyHeadline[],overrides:Partial<CompanyNewsResult>={}):CompanyNewsResult=>({
 symbol:"SNDK",items,alpaca:{status:"ok",retrievedAt:null},finnhub:{status:"ok",retrievedAt:null},...overrides,
});
const render=(data:CompanyNewsResult)=>renderToStaticMarkup(createElement(CompanyNewsContent,{data}));

describe("company news card",()=>{
 it("shows one combined chronological list and groups days in EAT",()=>{
  const html=render(result([
   story(),
   story({headline:"Earlier company update",publishedAt:"2026-12-19T21:00:00Z",providers:["Alpaca"]}),
   story({headline:"Previous day update",publishedAt:"2026-12-19T20:59:00Z",providers:["Alpaca","Finnhub"]}),
  ]));
  expect(html.match(/class="company-news-list"/g)).toHaveLength(1);
  expect(html.match(/class="company-news-day"/g)).toHaveLength(2);
  expect(html.match(/data-priority="high"/g)).toHaveLength(3);
  expect(html).toContain("High potential impact");
  expect(html).toContain("20 December 2026");
  expect(html).toContain("19 December 2026");
  expect(html).toContain("00:01 EAT");
  expect(html).toContain("23:59 EAT");
  expect(html.indexOf("Latest company update")).toBeLessThan(html.indexOf("Earlier company update"));
  expect(html.indexOf("Earlier company update")).toBeLessThan(html.indexOf("Previous day update"));
  expect(html).toContain('href="https://example.com/news"');
  expect(html).toContain("Example Wire");
  expect(html).toContain("via Finnhub");
  expect(html).toContain("via Alpaca / Finnhub");
 });
 it("retains coverage details, unlinked headlines and evidence flags",()=>{
  const html=render(result([story({url:null,review:true,unconfirmed:true,providers:["Alpaca"]})],{finnhub:{status:"quota",retrievedAt:null}}));
  expect(html).toContain("Some news coverage unavailable");
  expect(html).toContain("Quota unavailable");
  expect(html).toContain("Latest company update");
  expect(html).not.toContain('href="https://example.com/news"');
  expect(html).toContain("Association unconfirmed");
  expect(html).toContain("Review flagged");
 });
 it("distinguishes an empty feed from unavailable coverage",()=>{
  expect(render(result([],{alpaca:{status:"empty",retrievedAt:null},finnhub:{status:"empty",retrievedAt:null}}))).toContain("No recent company headlines");
  expect(render(result([],{finnhub:{status:"disabled",retrievedAt:null}}))).toContain("No potentially market-relevant headlines found in available coverage.");
 });
});
