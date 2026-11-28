import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ResearchAlertsView } from "./research-alerts";
import type { ResearchAlertsState } from "../lib/studio/research-alerts";
const state:ResearchAlertsState={version:1,enabled:false,status:"ready",baseline:null,alerts:[]};
const handlers={onToggle:()=>{},onCompare:()=>{},onClear:()=>{},onReset:()=>{},onCancel:()=>{}};
describe("research changes inbox presentation",()=>{
  it("makes consent explicit and leaves checks disabled before opt-in",()=>{
    const html=renderToStaticMarkup(<ResearchAlertsView state={state} busy={false} message="" confirmClear={false} {...handlers}/>);
    expect(html).toContain("Research-change alerts");
    expect(html).toContain("Enable research alerts");
    expect(html).toContain("No background push");
    expect(html).toMatch(/disabled=""[^>]*>Check for changes/);
    expect(html).not.toContain("No changes occurred");
  });
  it("labels an event as review-worthy and exposes the observed and published times",()=>{
    const html=renderToStaticMarkup(<ResearchAlertsView state={{...state,enabled:true,alerts:[{id:"material:event:NVDA",kind:"material",symbol:"NVDA",eventId:"event",category:"leadership",publishedAt:"2026-11-27T17:00:00Z",observedAt:"2026-11-27T17:05:00Z"}]}} busy={false} message="" confirmClear={false} {...handlers}/>);
    expect(html).toContain("NVDA: possible leadership development");
    expect(html).toContain("not independent event confirmation");
    expect(html).toContain("Published");
    expect(html).toContain("Observed");
  });
});
