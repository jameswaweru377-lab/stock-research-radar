export type Bar = {timestamp: string; close: number};
export const ranges = ["1D", "1W", "6M", "1Y", "5Y"] as const;
export type Range = typeof ranges[number];
const months = {"6M": 6, "1Y": 12, "5Y": 60};

/** Both lists run oldest to newest. A day and a week are measured from the close before them. */
export function barsFor(range: Range, daily: Bar[], intraday: Bar[]): Bar[] {
  if (range === "1D") {
    const first = intraday[0], before = first && daily.findLast(bar => bar.timestamp.slice(0, 10) < first.timestamp.slice(0, 10));
    return before ? [before, ...intraday] : intraday;
  }
  if (range === "1W") return daily.slice(-6);
  const last = daily.at(-1);
  if (!last) return [];
  const start = new Date(last.timestamp.slice(0, 10) + "T00:00:00Z"), day = start.getUTCDate();
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - months[range]);
  start.setUTCDate(Math.min(day, new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate()));
  const from = start.toISOString().slice(0, 10);
  return daily.filter(bar => bar.timestamp.slice(0, 10) >= from);
}
/** Fewer points to draw, always keeping both ends, the highest and the lowest. */
export function thin(bars: Bar[], max: number): Bar[] {
  if (bars.length <= max) return bars;
  const keep = new Set([0, bars.length - 1]);
  let high = 0, low = 0;
  bars.forEach((bar, i) => {
    if (bar.close > bars[high]!.close) high = i;
    if (bar.close < bars[low]!.close) low = i;
  });
  keep.add(high).add(low);
  const steps = max - 3;
  for (let i = 1; i < steps; i++) keep.add(Math.round(i * (bars.length - 1) / steps));
  return bars.filter((_, i) => keep.has(i));
}
export function points(bars: Bar[], width: number, height: number): {x: number; y: number}[] {
  const closes = bars.map(bar => bar.close), high = Math.max(...closes), low = Math.min(...closes);
  return closes.map((close, i) => ({x: bars.length > 1 ? i * width / (bars.length - 1) : 0, y: high === low ? height / 2 : (high - close) / (high - low) * height}));
}
/** Which point a finger at x is on. */
export function nearest(x: number, width: number, count: number): number {
  return width > 0 ? Math.max(0, Math.min(count - 1, Math.round(x / width * (count - 1)))) : 0;
}
export function rangeChange(bars: Bar[]): number | null {
  const first = bars[0], last = bars.at(-1);
  return first && last && bars.length > 1 ? (last.close / first.close - 1) * 100 : null;
}
