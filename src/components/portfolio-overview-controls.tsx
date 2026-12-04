import type { ChartPoint } from "../lib/studio/workspace-evidence";
import styles from "./studio-dashboard.module.css";

const rangeDays = { "1d": 1, "1w": 7, "1m": 30, "3m": 90, "6m":180, "1y":365, "2y":730, "3y":1095, "5y":1825, all: Infinity } as const;
const ranges = ["1d", "1w", "1m", "3m", "6m", "1y", "2y", "3y", "5y", "all"] as const;
export type PortfolioRange = (typeof ranges)[number];

export function portfolioHistoryInRange(points: ChartPoint[], range: PortfolioRange) {
  if (range === "all") return points;
  const last = points.at(-1);
  if (!last) return [];
  const cutoff = Date.parse(last.date) - rangeDays[range] * 86_400_000;
  return points.filter(point => Date.parse(point.date) >= cutoff);
}

export function PortfolioChartRanges({ label, range, onChange }: {
  label: string;
  range: PortfolioRange;
  onChange: (range: PortfolioRange) => void;
}) {
  return <div className="studio-range mt-2 flex flex-wrap gap-1" role="group" aria-label={label}>
    {ranges.map(option => <button key={option} type="button" aria-pressed={option === range}
      className={option === range ? "action" : "control"} onClick={() => onChange(option)}>
      {option.toUpperCase()}
    </button>)}
  </div>;
}

function tone(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "muted";
  return value > 0 ? "positive" : value < 0 ? "negative" : "neutral";
}

export function PortfolioOverviewValues({ valueLabel, value, totalReturn, profitLoss, formatMoney, formatPercent }: {
  valueLabel: string;
  value: number | null;
  totalReturn: number | null;
  profitLoss: number | null;
  formatMoney: (value: number) => string;
  formatPercent: (value: number | null) => string;
}) {
  const money = (amount: number | null) => amount === null ? "Unavailable" : formatMoney(amount);
  const profit = money(profitLoss);
  return <div className={styles.portfolioValues}>
    <div><span>{valueLabel}</span><strong>{money(value)}</strong></div>
    <div><span>Total return</span><strong data-tone={tone(totalReturn)}>{formatPercent(totalReturn)}</strong></div>
    <div><span>Profit / loss</span><strong data-tone={tone(profitLoss)}>{profitLoss !== null && profitLoss > 0 && !/unavailable/i.test(profit) ? "+" : ""}{profit}</strong></div>
  </div>;
}
