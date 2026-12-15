import type { ChartBar } from "./chart-intervals";

/** Only bars whose time period has ended. The newest bar of an intraday chart is still forming and moves
 * with every trade; a model that read it would change its answer (and redraw its marks) several times a
 * minute. Judging by the open and close of finished candles keeps the answer steady. */
export function closedBars<T extends ChartBar>(bars: readonly T[], stepMs: number, now: number): T[] {
  return bars.filter(bar => Date.parse(bar.timestamp) + stepMs <= now);
}
