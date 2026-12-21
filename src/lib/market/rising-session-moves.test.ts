import { describe, expect, it } from "vitest";
import { risingSessionMoves, risingTopRows } from "./rising-session-moves";
import type { SessionQuote } from "./session-quote";

const regular = new Date("2026-12-21T18:00:00Z");
const prior = "2026-12-18T05:00:00Z";
function quote(price: number, patch: Partial<SessionQuote> = {}): SessionQuote {
  return { price, previousClose: 100, previousCloseAsOf: prior, changePercent: price - 100,
    feed: "iex", priceKind: "last-trade", asOf: "2026-12-21T17:59:00Z", status: "current", session: "regular", ...patch };
}
const members = ["AAA", "BBB", "CCC", "DDD", "EEE", "FFF", "GGG", "HHH", "III"].map(symbol => ({ symbol, name: symbol, score: 99 }));

describe("Rising steadily session moves", () => {
  it("keeps only members of the existing first 30; caps, filters, and sorts gains with stable ties", () => {
    const names = Array.from({length: 31}, (_, i) => ({symbol:"S"+i, name:"Name "+i,score:100-i}));
    expect(risingTopRows(names).map(x=>x.symbol)).toEqual(names.slice(0,30).map(x=>x.symbol));
    const list = risingTopRows([...members,...names]);
    const quotes = { AAA:quote(102), BBB:quote(104), CCC:quote(104), DDD:quote(101), EEE:quote(100), FFF:quote(99),
      GGG:quote(103), HHH:quote(101.5), III:quote(101.6), S30:quote(999), GLOBAL:quote(999) };
    const result = risingSessionMoves(list, quotes, {}, regular);
    expect(result.rows.map(x=>x.symbol)).toEqual(["BBB", "CCC", "GGG", "AAA", "III"]);
    expect(result.rows[0].percent).toBeCloseTo(4);
    expect(result.covered).toBe(9);
  });
  it("rejects stale, future, other-session, old-reference, and regular midpoint observations", () => {
    const quotes = { AAA:quote(105,{ status:"stale" }), BBB:quote(105,{ asOf:"2026-12-21T17:40:00Z" }),
      CCC:quote(105,{ previousCloseAsOf:"2026-12-17T05:00:00Z" }), DDD:quote(105,{ asOf:"2026-12-21T18:01:00Z" }),
      EEE:quote(105,{ asOf:"2026-12-18T17:59:00Z" }), FFF:quote(105,{ priceKind:"indicative-midpoint" }),
      GGG:quote(105,{ session:"pre-market", asOf:"2026-12-21T14:20:00Z" }),
      HHH:quote(105,{ feed:"delayed_sip", asOf:"2026-12-21T17:44:00Z" }), III:quote(105,{previousClose:null}) };
    expect(risingSessionMoves(members, quotes, {}, regular).rows.map(x=>x.symbol)).toEqual(["HHH"]);
    expect(risingSessionMoves(members, quotes, {}, new Date("2026-12-26T18:00:00Z")).phase).toBe("closed");
  });
  it("uses the appropriate dated pre-market, after-hours and overnight close", () => {
    const pre = quote(105,{ feed:"delayed_sip", session:"pre-market", asOf:"2026-12-21T13:46:00Z", priceKind:"indicative-midpoint" });
    expect(risingSessionMoves(members, {AAA:pre}, {}, new Date("2026-12-21T14:00:00Z")).rows[0]?.percent).toBeCloseTo(5);
    const after = quote(105,{ feed:"delayed_sip", session:"after-hours", asOf:"2026-12-21T21:45:00Z" });
    const dailyBar = { asOf:"2026-12-21T05:00:00Z",close:104 } as NonNullable<import("./alpaca").AlpacaMarketEvidence["dailyBar"]>;
    const sip = { feed:"delayed_sip",dailyBar } as import("./alpaca").AlpacaMarketEvidence;
    const at = new Date("2026-12-21T22:00:00Z");
    expect(risingSessionMoves(members,{AAA:after},{},at).rows).toHaveLength(0);
    expect(risingSessionMoves(members,{AAA:after},{AAA:{...sip,dailyBar:{...dailyBar,asOf:prior}}},at).rows).toHaveLength(0);
    expect(risingSessionMoves(members,{AAA:after},{AAA:sip},at).rows[0]?.percent).toBeCloseTo(100/104);
    const overnight = quote(105,{ feed:"overnight", session:"overnight", asOf:"2026-12-22T01:07:00Z", previousCloseAsOf:dailyBar.asOf });
    expect(risingSessionMoves(members,{AAA:overnight},{},new Date("2026-12-22T01:10:00Z")).rows[0]?.percent).toBeCloseTo(5);
  });
});
