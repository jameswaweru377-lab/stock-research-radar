/** Which workflow runs each track-record card, when it runs on its own, and when a manual run is worth doing.
 * The cron fields must match the workflow file; research-runs.test.ts checks that. All times are UTC. */
export type RunSpec = { workflow: string | null; every: "weekly" | "monthly" | null; dow?: number; dom?: number; hour: number; minute: number };

const weeklySun = (workflow: string, hour: number): RunSpec => ({ workflow, every: "weekly", dow: 0, hour, minute: 17 });
const monthly = (workflow: string, dom: number, hour: number, minute = 17): RunSpec => ({ workflow, every: "monthly", dom, hour, minute });

export const runSpecs: Record<string, RunSpec> = {
  "Ranked, quality score": monthly("ewom-monthly.yml", 3, 7, 23),
  "Ranked list vs the average stock": monthly("ewom-monthly.yml", 3, 7, 23),
  "Ranked list vs SPY, after costs": monthly("research-ranked-v3.yml", 6, 1),
  "Momentum leaders": monthly("research-momentum-thresholds.yml", 4, 13),
  "Switching off in weak markets": monthly("research-momentum-switch.yml", 4, 7),
  "Chart BUY / SELL marks": weeklySun("research-liquidity-hunter.yml", 6),
  "Sell after bad results": monthly("research-earnings-exit.yml", 5, 7),
  "Small-stock jumps": weeklySun("research-small-spikes.yml", 1),
  "Insider cluster buys": monthly("research-insider-cluster.yml", 7, 1),
  "After a big good results day": monthly("research-earnings-drift.yml", 8, 1),
  "New 52-week highs": weeklySun("research-52-week-highs.yml", 11),
  "Ranked in calm and stressed markets": monthly("research-ranked-calm.yml", 9, 1),
  "Strong and rising": monthly("research-strong-rising.yml", 10, 1),
  "Strong but down": monthly("research-strong-but-down.yml", 11, 1),
  "10-month average rule on Ranked": monthly("research-ranked-guard.yml", 6, 2, 47),
};

const DAY = 864e5;
export const everyLabel = (s: RunSpec) => (s.every === "weekly" ? "Weekly" : s.every === "monthly" ? "Monthly" : "Not scheduled");

export function nextRun(s: RunSpec, now: Date): Date | null {
  if (!s.every) return null;
  if (s.every === "weekly") {
    const d = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + ((s.dow! - now.getUTCDay() + 7) % 7), s.hour, s.minute);
    return new Date(d > now.getTime() ? d : d + 7 * DAY);
  }
  const t = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), s.dom!, s.hour, s.minute);
  return new Date(t > now.getTime() ? t : Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, s.dom!, s.hour, s.minute));
}

/** Start of the current data period: the 1st of the month, or the latest Sunday. A test only gets new data once per period. */
const periodStart = (s: RunSpec, now: Date) => s.every === "monthly"
  ? Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
  : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - now.getUTCDay());

/** Why a manual run is not allowed now, or null when it is. A failed or missing last success never blocks a retry. */
export function manualBlock(s: RunSpec, lastSuccessAt: Date | null, now: Date): string | null {
  if (!s.workflow) return "No test code yet, so there is nothing to run.";
  if (lastSuccessAt && lastSuccessAt.getTime() >= periodStart(s, now))
    return s.every === "monthly" ? "Already ran this month. A new run is useful after month-end." : "Already ran this week. A new run is useful from Sunday.";
  return null;
}
