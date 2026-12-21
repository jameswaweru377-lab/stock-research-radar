import type { AlpacaMarketEvidence } from "./alpaca";
import type { SessionQuote } from "./session-quote";
import type { MomentumLeader } from "./momentum-leaders";
import { SESSION_QUOTE_MAX_AGE } from "./session-quote";
import { lastCompletedSipSession, marketSessionDate, marketSessionState, marketSessionTradingDate, previousMarketSessionDate } from "../studio/market-session";

export type RisingMember = Pick<MomentumLeader, "symbol" | "name">;
export const RISING_TOP_COUNT = 30;

export function risingTopRows(ordered: readonly RisingMember[]): RisingMember[] {
  const seen = new Set<string>();
  // The listings worker already saves the rows in score order. The first 30
  // are the universe, even if a row or quote is subsequently unavailable.
  return ordered.slice(0, RISING_TOP_COUNT).flatMap(row => {
    if (typeof row?.symbol !== "string" || !/^[A-Z][A-Z0-9.-]{0,9}$/.test(row.symbol) || seen.has(row.symbol)) return [];
    seen.add(row.symbol);
    return [{symbol: row.symbol, name: typeof row.name === "string" && row.name.trim() ? row.name : row.symbol}];
  });
}

const positive = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
type Reading = {percent:number; asOf:string; feed:NonNullable<SessionQuote["feed"]>; indicative:boolean};

function acceptedMove(quote: SessionQuote | undefined, snapshot: AlpacaMarketEvidence | undefined, now: Date,
  phase: ReturnType<typeof marketSessionState>, session: string, priorSession: string | null): Reading | null {
  if (!quote || !Object.hasOwn(quote, "asOf") || quote.status !== "current" || quote.session !== phase ||
      !positive(quote.price) || quote.changeBasis === "completed-regular") return null;
  const at = new Date(quote.asOf), age = now.valueOf() - at.valueOf(), feed = quote.feed;
  if (!Number.isFinite(age) || age < 0 || marketSessionState(at) !== phase || marketSessionTradingDate(at) !== session) return null;
  if (!feed || (phase === "overnight" ? feed !== "overnight" : phase === "regular" ? feed !== "iex" && feed !== "delayed_sip" : feed !== "delayed_sip")) return null;
  if (age > (feed === "overnight" ? 5*60_000 : feed === "delayed_sip" ? 20*60_000 : SESSION_QUOTE_MAX_AGE)) return null;
  if (phase === "regular" && quote.priceKind !== "last-trade") return null;

  let close = quote.previousClose;
  if (phase === "after-hours") {
    const day = snapshot?.dailyBar;
    // The previousDailyBar of the quote is normally yesterday's daily bar, not
    // this afternoon's close. Use the quote feed's dated daily bar only after
    // that session's delayed close can be observed.
    if (snapshot?.feed !== feed || !day || lastCompletedSipSession(now) !== session ||
        marketSessionDate(new Date(day.asOf)) !== session) return null;
    close = day.close;
  } else if (!priorSession || !quote.previousCloseAsOf ||
      marketSessionDate(new Date(quote.previousCloseAsOf)) !== priorSession ||
      Date.parse(quote.previousCloseAsOf) >= at.valueOf()) return null;

  if (!positive(close)) return null;
  const percent = (quote.price / close - 1) * 100;
  return Number.isFinite(percent) ? {percent, feed, asOf:quote.asOf, indicative:quote.priceKind === "indicative-midpoint"} : null;
}

export function risingSessionMoves(members: readonly RisingMember[], quotes: Record<string, SessionQuote>,
  snapshots: Record<string, AlpacaMarketEvidence>, now:Date) {
  const phase = marketSessionState(now);
  const session = marketSessionTradingDate(now);
  const prior = session ? previousMarketSessionDate(new Date(session + "T17:00:00Z")) : null;
  const valid = session ? risingTopRows(members).flatMap(row => {
    const move = acceptedMove(Object.hasOwn(quotes,row.symbol) ? quotes[row.symbol] : undefined,
      Object.hasOwn(snapshots,row.symbol) ? snapshots[row.symbol] : undefined, now, phase, session, prior);
    return move ? [{...row,...move}] : [];
  }) : [];
  const rows = valid.filter(row => row.percent > 0).sort((a,b) => b.percent-a.percent).slice(0,5);
  return {phase, session, covered:valid.length, rows};
}
