import {describe,expect,it} from "vitest";
import {canRefreshPortfolioQuotes, decodePortfolioBusinessGroups, holdingQuoteSymbols, selectDelayedMark} from "./portfolio-delayed";

const before = Date.parse("2026-12-21T14:44:59Z");
const now = Date.parse("2026-12-21T14:45:30Z");
describe("delayed portfolio quotes",()=>{
  it("opens only after the delayed regular session begins",()=>{
    expect(canRefreshPortfolioQuotes(before)).toBe(false);
    expect(canRefreshPortfolioQuotes(now)).toBe(true);
    expect(canRefreshPortfolioQuotes(Date.parse("2026-12-21T21:15:00Z"))).toBe(false);
    expect(canRefreshPortfolioQuotes(Date.parse("2026-12-25T14:50:00Z"))).toBe(false);
  });
  it("does not infer symbols from unresolved labels and deduplicates",()=>{
    expect(holdingQuoteSymbols(["FICT","Another issuer","FICT","ABC (unverified)","TEST.B"])).toEqual(["FICT","TEST.B"]);
  });
  it("rejects early, old, after-hours and wrong-feed marks",()=>{
    const get = (asOf:string,feed="delayed_sip")=>selectDelayedMark({feed,latestTrade:{price:12.5,asOf,session:"regular"}},now);
    expect(get("2026-12-21T14:30:00Z")).toEqual({price:12.5,asOf:"2026-12-21T14:30:00Z"});
    expect(get("2026-12-21T14:40:00Z")).toBeNull();
    expect(get("2026-12-21T14:24:00Z")).toBeNull();
    expect(get("2026-12-21T14:29:59Z")).toBeNull();
    expect(get("2026-12-21T14:30:00Z","IEX")).toBeNull();
  });
});

it("accepts only requested exact-symbol categories and handles missing older API fields",()=>{
 expect(decodePortfolioBusinessGroups({NVDA:"tech",FICT:"health",UNKNOWN:"fake",OUTSIDE:"money",constructor:"tech"},"NVDA,FICT,UNKNOWN")).toEqual({NVDA:"tech",FICT:"health"});
 expect(decodePortfolioBusinessGroups(undefined,"NVDA")).toBeUndefined();
 expect(decodePortfolioBusinessGroups([], "NVDA")).toBeUndefined();
});
