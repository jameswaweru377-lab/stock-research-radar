import type { HistorySeries } from "../history";
import { ANALYSIS_WINDOW, classifyMarketRegime } from "../market-regime";
import type { ChartBar } from "./chart-intervals";

export const regimeAxes = {
  Trend: ["Bullish", "Bearish", "Sideways", "Unavailable"],
  Volatility: ["High", "Typical", "Low", "Unavailable"],
  Volume: ["High", "Typical", "Low", "Unavailable"],
} as const;

export type RegimeAxis = keyof typeof regimeAxes;
type VolatilityOrVolume = (typeof regimeAxes.Volatility)[number];
export type SignalRegimes = {
  Trend: (typeof regimeAxes.Trend)[number];
  Volatility: VolatilityOrVolume;
  Volume: VolatilityOrVolume;
};

/** The newest proxy candle is excluded under the same policy as the tested symbols. */
export function historicalProxyRegimes(bars: ChartBar[], alreadyClosed=false): Map<string, SignalRegimes> {
  const complete = (alreadyClosed?bars:bars.slice(0, -1)).map(bar => ({
    date: bar.timestamp.slice(0, 10),
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume,
  }));
  const asOf = complete.at(-1)?.date;
  const observations = new Map<string, SignalRegimes>();
  if (!asOf) return observations;

  for (let index = ANALYSIS_WINDOW - 1; index < complete.length; index++) {
    const window = complete.slice(index - ANALYSIS_WINDOW + 1, index + 1);
    const latest = complete[index];
    const series: HistorySeries = {
      metadata: { symbol: "SPY", source: "Alpaca IEX", currency: "USD", adjustment: "split-adjusted" },
      importedAt: asOf + "T23:59:59Z",
      bars: window,
      wasReordered: false,
    };
    const { metrics, regime } = classifyMarketRegime(series, latest.date);
    if (!metrics) continue;

    const trend = metrics.close > metrics.sma50 && metrics.trendGap >= .01 ? "Bullish"
      : metrics.close < metrics.sma50 && metrics.trendGap <= -.01 ? "Bearish"
      : "Sideways";
    const volatility = regime === "high-volatility" || regime === "crisis" ? "High"
      : metrics.realizedVol20 < .15 && metrics.atr14Pct < .015 ? "Low"
      : "Typical";
    const volumeRatio = latest.volume / (window.slice(-21, -1).reduce((sum, bar) => sum + bar.volume, 0) / 20);
    const volume = volumeRatio >= 1.25 ? "High" : volumeRatio <= .8 ? "Low" : "Typical";
    observations.set(latest.date, { Trend: trend, Volatility: volatility, Volume: volume });
  }
  return observations;
}
