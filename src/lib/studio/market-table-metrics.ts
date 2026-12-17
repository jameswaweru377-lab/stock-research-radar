import {estimateDollarVolume} from "../facts";
import { calculateTechnicals, type TechnicalBar } from "./technical";

export type DailyMarketMetrics = {
  volume: number;
  estimatedDollarVolume: number | null;
  weekReturn: number | null;
  monthReturn: number | null;
  relativeVolume: number | null;
  rsi: number | null;
  atrPercent: number | null;
  high20: number | null;
  low20: number | null;
  beta20: number | null;
  /** One year of daily returns against SPY, merged in from the nightly momentum job. */
  beta1y?: number | null;
  sparkline?: number[];
};

const finite = (value: number): number | null => Number.isFinite(value) ? value : null;
const average = (values: number[]) => values.reduce((sum, x) => sum + x, 0) / values.length;

export function dailyMarketMetrics(rows: TechnicalBar[], reference: TechnicalBar[], retrievedAt: string,
    week: string | undefined, month: string | undefined, completedSession?:string): DailyMarketMetrics {
  const latest = rows.at(-1)!;
  const byDay = new Map(rows.map(row => [row.date, row]));
  const anchoredReturn = (date: string | undefined) => {
    const anchor = date ? byDay.get(date) : undefined;
    return anchor ? finite((latest.close / anchor.close - 1) * 100) : null;
  };
  // Form a suffix of consecutive benchmark sessions, so missing observations
  // cannot distort stock/benchmark beta, relative volume or the 20-session range.
  const aligned: TechnicalBar[] = [];
  for (let i = reference.length - 1; i >= 0; i--) {
    const row = byDay.get(reference[i].date);
    if (!row) break;
    aligned.push(row);
  }
  aligned.reverse();
  const technical = calculateTechnicals(aligned, { source: "Alpaca SIP daily", retrievedAt, stale: false, sessionAligned: true, completedSession });
  let beta20: number | null = null;
  if (aligned.length >= 21) {
    const stock = aligned.slice(-21);
    const market = reference.slice(-21);
    const returns = (bars: TechnicalBar[]) => bars.slice(1).map((row, i) => row.close / bars[i].close - 1);
    const x = returns(market), y = returns(stock), xMean = average(x), yMean = average(y);
    const variance = x.reduce((sum, value) => sum + (value - xMean) ** 2, 0);
    if (variance > 0) beta20 = finite(x.reduce((sum, value, i) => sum + (value - xMean) * (y[i] - yMean), 0) / variance);
  }
  return {
    volume: latest.volume, estimatedDollarVolume: estimateDollarVolume(latest.close,latest.volume),
    weekReturn: anchoredReturn(week), monthReturn: anchoredReturn(month), relativeVolume: technical.relativeVolume,
    sparkline: aligned.length>=5 ? aligned.slice(-5).map(bar=>(bar.close/aligned.at(-5)!.close-1)*100) : undefined,
    rsi: technical.rsi14, atrPercent: technical.atrPercent, high20: technical.resistance20, low20: technical.support20, beta20,
  };
}
