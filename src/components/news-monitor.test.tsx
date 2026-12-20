import { describe,expect,it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NewsMonitorControls, DevelopmentsMonitor, NewsMonitorPreference } from "./news-monitor";
import { initialMonitorReading,updateMonitorReading } from "../lib/studio/news-monitor";
import type { NewsEvidence } from "../lib/studio/types";
const at="2026-11-29T01:00:00Z";
const evidence:NewsEvidence={status:"ok",source:"Alpaca News",retrievedAt:at,reason:"Limited to one page; additional articles may exist.",items:[{id:"a",headline:"Nvidia CEO resigns",summary:"Possible leadership event.",source:"Test",url:null,publishedAt:at,symbols:["NVDA"],category:"leadership",material:true}]};
describe("browser-only material event monitor",()=>{
 it("defaults to automatic monitoring and explains limits without suggesting continuous coverage",()=>{
  const html=renderToStaticMarkup(<DevelopmentsMonitor initialEvidence={evidence}/>);
  expect(html).toContain('aria-checked="true"');
  expect(html).toMatch(/only while this page is visible/i);
  expect(html).toMatch(/provider delay/i);
  expect(html).toMatch(/when closed|closed or hidden/i);
  expect(html).toContain("Nvidia CEO resigns");
  expect(html).toContain("Review needed");
 });
 it("renders the shared settings-only control without a live feed",()=>{
  const html=renderToStaticMarkup(<NewsMonitorPreference/>);
  expect(html).toContain('aria-checked="true"');
  expect(html).toContain("Device preference");
  expect(html).not.toContain("Last check");
 });
 it("labels detected flags and failed checks without buy/sell signals",()=>{
  const reading=updateMonitorReading(initialMonitorReading,{...evidence,status:"unavailable"},Date.parse(at));
  const html=renderToStaticMarkup(<NewsMonitorControls enabled reading={reading} onToggle={()=>{}}/>);
  expect(html).toContain('aria-checked="true"');
  expect(html).toContain("NVDA");
  expect(html).toMatch(/unavailable|incomplete/i);
  expect(html).toMatch(/price impact is unknown/i);
 });
});
