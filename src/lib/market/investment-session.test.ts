import { describe, expect, it } from "vitest";
import { appendInvestmentObservation, investmentSessionHoldingsKey, investmentSessionReading, parseInvestmentSession } from "./investment-session";
import type { AlpacaQuote } from "./alpaca";

const holdings = [{ ticker: "AAPL", shares_displayed: "2" }, { ticker: "MSFT", shares_displayed: 0.5 }];
const key = investmentSessionHoldingsKey(holdings);
const at = (time: string) => new Date("2026-11-30T" + time + "Z");
const quote = (symbol: string, price: number, previousClose: number, now: Date): AlpacaQuote => ({
  symbol, price, previousClose, asOf: now.toISOString(), previousCloseAsOf: "2026-11-27T05:00:00Z", changePercent: null, feed:"iex", priceKind:"last-trade",
});
const quotes = (now: Date, price = 110) => ({
  AAPL: quote("AAPL", price, 100, now),
  MSFT: quote("MSFT", 220, 200, now),
});

describe("actual portfolio intraday chart", () => {
  it("uses fractional shares, previous close, and one recorded observation per minute", () => {
    const first = at("15:00:01"), sameMinute = at("15:00:40"), next = at("15:01:00");
    let session = appendInvestmentObservation(null, key, quotes(first), first);
    session = appendInvestmentObservation(session, key, quotes(sameMinute, 111), sameMinute);
    session = appendInvestmentObservation(session, key, quotes(next, 109), next);
    const reading = investmentSessionReading(session, key, next);
    expect(reading.points.map(p => [p.date, p.value])).toEqual([
      [sameMinute.toISOString(), 332], [next.toISOString(), 328],
    ]);
    expect(reading.latest?.change).toBe(28);
    expect(reading.latest?.returnPercent).toBeCloseTo(28 / 3);
  });

  it("keeps the last complete observation when current-session evidence is incomplete", () => {
    const first = at("15:00:00"), later = at("15:20:00");
    const current = quotes(first);
    const session = appendInvestmentObservation(null, key, current, first);
    expect(appendInvestmentObservation(session, key, { AAPL: quotes(later).AAPL }, later)).toBe(session);
    const previousSession = { ...current, MSFT: { ...current.MSFT, asOf: "2026-11-27T16:00:00Z" } };
    expect(appendInvestmentObservation(session, key, previousSession, later)).toBe(session);
    expect(appendInvestmentObservation(session, key, quotes(at("21:05:00")), at("21:05:00"))).toBe(session);
    expect(investmentSessionReading(session, key, at("21:05:00"))).toMatchObject({ open: false, latest: { value: 330 } });
  });

  it("labels the oldest trade when a holding's latest eligible trade is earlier today", () => {
    const now = at("16:00:00"), earlier = at("15:00:00");
    const session = appendInvestmentObservation(null, key, { ...quotes(now), MSFT: quotes(earlier).MSFT }, now);
    expect(investmentSessionReading(session, key, now).latest).toMatchObject({
      value: 330, date: now.toISOString(), oldestTradeAt: earlier.toISOString(),
    });
  });

  it("isolates observations by New York date and current share quantities", () => {
    const now = at("15:00:00"), session = appendInvestmentObservation(null, key, quotes(now), now);
    expect(investmentSessionHoldingsKey([...holdings].reverse())).toBe(key);
    expect(investmentSessionReading(session, investmentSessionHoldingsKey(holdings.slice(1)), now).points).toEqual([]);
    expect(investmentSessionReading(session, key, new Date("2026-12-01T15:00:00Z")).points).toEqual(session.observations);
    expect(appendInvestmentObservation(null, key, quotes(at("14:20:00")), at("14:20:00")).observations).toEqual([]);
  });
});

it("restores validated recent observations for the same holdings across market closures",()=>{
 const now=new Date("2026-11-30T15:02:00Z");
 const record={date:"2026-11-30",holdingsKey:key,observations:[{date:"2026-11-30T15:00:00.000Z",value:330,change:30,returnPercent:10,oldestTradeAt:"2026-11-30T15:00:00.000Z"}]};
 expect(parseInvestmentSession(JSON.stringify(record),key,now)?.observations).toHaveLength(1);
 expect(parseInvestmentSession(JSON.stringify(record),investmentSessionHoldingsKey(holdings.slice(1)),now)).toBeNull();
 expect(parseInvestmentSession(JSON.stringify({...record,date:"2026-11-27",observations:[{...record.observations[0],date:"2026-11-27T15:00:00.000Z",oldestTradeAt:"2026-11-27T15:00:00.000Z"}]}),key,now)?.observations).toHaveLength(1);\n expect(parseInvestmentSession(JSON.stringify({...record,date:"2026-11-20",observations:[{...record.observations[0],date:"2026-11-20T15:00:00.000Z",oldestTradeAt:"2026-11-20T15:00:00.000Z"}]}),key,now)).toBeNull();
 expect(parseInvestmentSession(JSON.stringify({...record,observations:[{...record.observations[0],value:NaN}]}),key,now)).toBeNull();
});
