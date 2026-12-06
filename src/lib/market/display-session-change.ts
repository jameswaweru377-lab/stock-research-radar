import { marketSessionDate, marketSessionTradingDate, previousMarketSessionDate } from "../studio/market-session";
import type { AlpacaQuote } from "./alpaca";

type CloseReference = Pick<AlpacaQuote, "previousClose" | "previousCloseAsOf" | "asOf"> & { feed?: string | null };

export function displaySessionChange(close: number | undefined, at: string | undefined, feed: string | null | undefined, reference: CloseReference | null | undefined) {
  const venue = feed?.toLowerCase();
  if (!close || !Number.isFinite(close) || close <= 0 || !at ||
      (venue !== "iex" && venue !== "delayed_sip") ||
      !reference || reference.feed?.toLowerCase() !== venue || !reference.previousClose ||
      !Number.isFinite(reference.previousClose) || reference.previousClose <= 0 || !reference.previousCloseAsOf) return null;
  const time = new Date(at);
  const session = marketSessionTradingDate(time) ?? marketSessionDate(time);
  const quoteSession = marketSessionTradingDate(new Date(reference.asOf));
  const prior = marketSessionDate(new Date(reference.previousCloseAsOf));
  if (!session || session !== quoteSession || !prior ||
      prior !== previousMarketSessionDate(new Date(session + "T17:00:00Z"))) return null;
  return { delta: close - reference.previousClose, percent: (close / reference.previousClose - 1) * 100 };
}

export function snapshotCandleChange(quote: AlpacaQuote | undefined) {
  const evidence = quote?.marketEvidence;
  const bar = evidence?.minuteBar;
  if (!bar || !evidence || !quote) return null;
  const change = displaySessionChange(bar.close, bar.asOf, evidence.feed, { ...quote, feed: evidence.feed });
  return change ? { ...change, close: bar.close, asOf: bar.asOf, feed: evidence.feed } : null;
}

export function formatSessionChange(value: number | null | undefined) {
  return value == null || !Number.isFinite(value) ? "Change unavailable" :
    (value >= 0 ? "+" : "−") + Math.abs(value).toFixed(2) + "%";
}
