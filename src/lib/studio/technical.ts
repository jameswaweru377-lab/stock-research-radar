import {relativeVolume as volumeRatio} from "../facts";
/** Reproducible research-only indicators from chronological completed daily split-adjusted OHLCV. */
export type TechnicalBar = { date: string; open: number; high: number; low: number; close: number; volume: number };
export type TechnicalEvidence = {
  status: "ok" | "partial" | "stale" | "unavailable";
  source: string;
  asOf: string | null;
  retrievedAt: string | null;
  adjustmentMethod: "split";
  reason: string | null;
  observations: number;
  rsi14: number | null;
  macdLine: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  atr14: number | null;
  atrPercent: number | null;
  /** Inclusive historical 20 completed-session low/high, not price floors or targets. */
  support20: number | null;
  resistance20: number | null;
  relativeVolume: number | null;
  trend: "uptrend" | "downtrend" | "mixed" | "unavailable";
};
export type TechnicalContext = { source: string; retrievedAt: string | null; stale: boolean; sessionAligned: boolean; truncated?: boolean; completedSession?:string };
const DAY = 86_400_000;
const nyDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const valid = (value: number) => typeof value === "number" && Number.isFinite(value);
const finite = (value: number): number | null => valid(value) ? value : null;
const avg = (values: number[]) => values.reduce((mean, value, index) => mean + (value - mean) / (index + 1), 0);

export function unavailableTechnicals(context: TechnicalContext, reason: string): TechnicalEvidence {
  return { status: "unavailable", source: context.source, asOf: null, retrievedAt: context.retrievedAt, adjustmentMethod: "split", reason,
    observations: 0, rsi14: null, macdLine: null, macdSignal: null, macdHistogram: null,
    atr14: null, atrPercent: null, support20: null, resistance20: null, relativeVolume: null, trend: "unavailable" };
}
function validateBars(rows: TechnicalBar[], retrievedAt: string | null, completedSession?:string): boolean {
  if (!rows.length || rows.length > 280 || !retrievedAt || !Number.isFinite(Date.parse(retrievedAt))) return false;
  const cutoff = nyDate.format(new Date(retrievedAt)); // Exclude the entire current US day; never use a possibly incomplete bar.
  let previous = "";
  for (const row of rows) {
    if (!row || typeof row.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return false;
    const day = new Date(row.date + "T00:00:00Z");
    if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== row.date ||
      row.date <= previous || (row.date >= cutoff && !(row.date === cutoff && completedSession === cutoff)) || [0, 6].includes(day.getUTCDay()) ||
      ![row.open, row.high, row.low, row.close].every(value => valid(value) && value > 0) ||
      row.high < Math.max(row.open, row.close, row.low) || row.low > Math.min(row.open, row.close, row.high) ||
      !valid(row.volume) || row.volume < 0) return false;
    previous = row.date;
  }
  return true;
}

/** Wilder mean: first N observations use SMA; subsequent values use alpha=1/N. */
function wilder(values: number[], period: number): number | null {
  if (values.length < period) return null;
  let value = avg(values.slice(0, period));
  for (let i = period; i < values.length; i++) value += (values[i] - value) / period;
  return finite(value);
}
function ema(values: number[], period: number): number[] {
  if (values.length < period) return [];
  const result = [avg(values.slice(0, period))];
  const alpha = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    const previous = result[result.length - 1];
    result.push(previous + alpha * (values[i] - previous));
  }
  return result;
}

/** The caller aligns observed dates to the SPY session reference when available.
 * The engine refuses malformed bars and never bridges a long calendar gap.
 * EMA/Wilder values are explicitly initialized using the available suffix,
 * not a reconstructed earlier price history.
 */
export function calculateTechnicals(rows: TechnicalBar[], context: TechnicalContext): TechnicalEvidence {
  if (!validateBars(rows, context.retrievedAt,context.completedSession)) return unavailableTechnicals(context, "No eligible validated OHLCV series for technical analysis.");
  let start = rows.length - 1;
  while (start > 0 && Date.parse(rows[start].date) - Date.parse(rows[start - 1].date) <= 4 * DAY) start--;
  const data = rows.slice(start);
  const latest = data[data.length - 1];
  const closes = data.map(row => row.close);
  const changes = closes.slice(1).map((close, i) => close - closes[i]);
  const gain = wilder(changes.map(change => Math.max(0, change)), 14);
  const loss = wilder(changes.map(change => Math.max(0, -change)), 14);
  const rsi14 = gain !== null && loss !== null
    ? loss === 0 ? gain === 0 ? 50 : 100 : finite(100 - 100 / (1 + gain / loss))
    : null;

  const fast = ema(closes, 12);
  const slow = ema(closes, 26);
  const macd = slow.map((value, i) => fast[i + 26 - 12] - value);
  const signals = ema(macd, 9);
  const macdLine = macd.length ? finite(macd[macd.length - 1]) : null;
  const macdSignal = signals.length ? finite(signals[signals.length - 1]) : null;
  const macdHistogram = macdLine !== null && macdSignal !== null ? finite(macdLine - macdSignal) : null;

  // First observed true range is high-low; subsequent ranges account for gaps from prior closes.
  const ranges = data.map((bar, i) => i === 0 ? bar.high - bar.low
    : Math.max(bar.high - bar.low, Math.abs(bar.high - data[i - 1].close), Math.abs(bar.low - data[i - 1].close)));
  const atr14 = wilder(ranges, 14);
  const atrPercent = atr14 !== null ? finite(atr14 / latest.close * 100) : null;
  const support20 = data.length >= 20 ? Math.min(...data.slice(-20).map(row => row.low)) : null;
  const resistance20 = data.length >= 20 ? Math.max(...data.slice(-20).map(row => row.high)) : null;
  const baselineVolume = data.length >= 21 ? avg(data.slice(-21, -1).map(row => row.volume)) : null;
  const relativeVolume = volumeRatio(latest.volume,baselineVolume);
  const sma50 = data.length >= 50 ? finite(avg(closes.slice(-50))) : null;
  const sma200 = data.length >= 200 ? finite(avg(closes.slice(-200))) : null;
  const trend = sma50 === null || sma200 === null ? "unavailable" : latest.close > sma50 && sma50 > sma200 ? "uptrend"
    : latest.close < sma50 && sma50 < sma200 ? "downtrend" : "mixed";

  const indicators = [rsi14, macdLine, macdSignal, macdHistogram, atr14, atrPercent, support20, resistance20, relativeVolume];
  const any = indicators.some(value => value !== null) || trend !== "unavailable";
  const issues: string[] = [];
  if (context.stale) issues.push("Completed OHLCV observations are stale.");
  if (!context.sessionAligned) issues.push("Session alignment to the SPY reference is unverified.");
  if (start > 0 || context.truncated) issues.push("Indicators use only the latest contiguous observations; an earlier date lacks eligible data.");
  if (indicators.some(value => value === null) || trend === "unavailable") issues.push("Some indicators have insufficient observations or no usable baseline.");
  return {
    status: !any ? "unavailable" : context.stale ? "stale" : issues.length ? "partial" : "ok",
    source: context.source, asOf: latest.date, retrievedAt: context.retrievedAt, adjustmentMethod: "split",
    reason: issues.join(" ") || null, observations: data.length,
    rsi14, macdLine, macdSignal, macdHistogram, atr14, atrPercent, support20, resistance20, relativeVolume, trend,
  };
}
