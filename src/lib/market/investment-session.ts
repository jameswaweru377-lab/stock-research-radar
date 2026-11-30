import type { ActualInvestment } from "../actual-investment";
import { valueInvestment } from "../investment-valuation";
import { marketSessionDate, marketSessionOpen } from "../studio/market-session";
import type { ChartPoint } from "../studio/workspace-evidence";
import type { AlpacaQuote } from "./alpaca";
import { currentSessionQuote } from "./session-quote";

type Holding = Pick<ActualInvestment["holdings"][number], "ticker" | "shares_displayed">;
type Observation = ChartPoint & { change: number; returnPercent: number; oldestTradeAt: string };
type Session = { date: string | null; holdingsKey: string; observations: Observation[] };

export function investmentSessionHoldingsKey(holdings: ActualInvestment["holdings"]) {
  return JSON.stringify(holdings.map(row => [row.ticker, row.shares_displayed]).sort((a, b) =>
    JSON.stringify(a).localeCompare(JSON.stringify(b))));
}

export function appendInvestmentObservation(session: Session | null, holdingsKey: string,
  quotes: Record<string, AlpacaQuote>, checkedAt: Date): Session {
  const date = marketSessionDate(checkedAt);
  const base = session?.date === date && session.holdingsKey === holdingsKey
    ? session
    : { date, holdingsKey, observations: [] };
  if (!marketSessionOpen(checkedAt)) return base;
  const holdings: Holding[] = (JSON.parse(holdingsKey) as [Holding["ticker"], Holding["shares_displayed"]][]).map(
    ([ticker, shares_displayed]) => ({ ticker, shares_displayed }));
  if (!holdings.length) return base;
  // A portfolio mark can use each holding's latest trade from today even when
  // one stock trades infrequently on IEX. Preserve the oldest trade timestamp.
  const validQuotes = Object.fromEntries(Object.entries(quotes).filter(([symbol, quote]) =>
    currentSessionQuote(quote, symbol, checkedAt, Infinity) !== null));
  const { total, dailyChange, dailyReturn, positions } = valueInvestment(holdings, validQuotes);
  if (total === null || dailyChange === null || dailyReturn === null ||
    ![total, dailyChange, dailyReturn].every(Number.isFinite)) return base;
  const last = base.observations.at(-1);
  const ms = checkedAt.valueOf();
  if (last && Date.parse(last.date) >= ms) return base;
  const sameMinute = last && Math.floor(Date.parse(last.date) / 60_000) === Math.floor(ms / 60_000);
  const oldestTradeAt = new Date(Math.min(...positions.map(position => Date.parse(position.asOf ?? "")))).toISOString();
  const observation = {
    date: checkedAt.toISOString(), value: total, change: dailyChange, returnPercent: dailyReturn, oldestTradeAt,
  };
  const previous = sameMinute ? base.observations.slice(0, -1) : base.observations;
  return { ...base, observations: [...previous, observation].slice(-400) };
}

export function investmentSessionReading(session: Session | null, holdingsKey: string, now: Date) {
  const date = marketSessionDate(now);
  const points = session?.date === date && session.holdingsKey === holdingsKey ? session.observations : [];
  return { points, latest: points.at(-1) ?? null, open: marketSessionOpen(now) };
}
