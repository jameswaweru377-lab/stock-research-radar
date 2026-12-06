import { describe,expect,it } from "vitest";
import { listingDisplayQuote } from "./display-quote";
describe("shared SIP listing display quote",()=>{
  it("preserves the listing close and session return",()=>{
    const quote=listingDisplayQuote("NVDA",{date:"2026-12-04",close:138.81,change:(138.81/150.57-1)*100,volume:345830000,relativeVolume:null});
    expect(quote?.price).toBe(138.81);
    expect(quote?.change).toBeCloseTo(-11.76);
    expect(quote?.changePercent).toBeCloseTo(-7.81,2);
  });
  it("does not invent a missing price or previous close",()=>{
    expect(listingDisplayQuote("NVDA",undefined)).toBeNull();
    expect(listingDisplayQuote("NVDA",{date:"2026-12-04",close:138.81,change:null,volume:0,relativeVolume:null})?.change).toBeNull();
  });
});
