import {researchSessions, isResearchSession} from "../market/research-calendar";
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

/** Extra screener windows, separate from the existing 1-day and 31-calendar-day columns. */
export const screenerTrendKeys = ["fiveDay", "fortnight", "halfYear", "yearReturn", "twoYear"] as const;
export type ScreenerTrendKey = typeof screenerTrendKeys[number];
export type ScreenerTrendReturns = Record<ScreenerTrendKey, number | null>;
export const isScreenerTrendKey = (key: string): key is ScreenerTrendKey => (screenerTrendKeys as readonly string[]).includes(key);
const DAY = 86400000;
const shiftDate = (day: string, days: number) => new Date(Date.parse(day+"T00:00:00Z")+days*DAY).toISOString().slice(0,10);
function monthsBefore(day: string, months: number) {
  const date = new Date(day+"T00:00:00Z");
  const target = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()-months,1));
  const last = new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(),last));
  return target.toISOString().slice(0,10);
}
/** Five completed trading-session intervals; other windows use calendar dates rounded back
 * to the immediately preceding US exchange session, not the nearest bar for each stock. */
export function trendAnchors(session: string): Record<ScreenerTrendKey,string> | null {
  if (!isResearchSession(session)) return null;
  const sessions=researchSessions(shiftDate(session,-20),session);
  const previous=(target:string)=>researchSessions(shiftDate(target,-7),target).at(-1);
  const fiveDay=sessions.at(-6),fortnight=previous(shiftDate(session,-14)),halfYear=previous(monthsBefore(session,6)),
    yearReturn=previous(monthsBefore(session,12)),twoYear=previous(monthsBefore(session,24));
  return fiveDay&&fortnight&&halfYear&&yearReturn&&twoYear?{fiveDay,fortnight,halfYear,yearReturn,twoYear}:null;
}
const validPrice = (value: unknown): value is number => typeof value==="number"&&Number.isFinite(value)&&value>0;
/** Both provider and published closing prices must agree on the same split-adjusted basis.
 * A missing exact anchor (e.g. a recent IPO) is unavailable, never zero or a shorter return. */
export function priceTrendReturns(saved: number, latest: number | null, anchors: Partial<Record<ScreenerTrendKey,number|null>>): ScreenerTrendReturns | null {
  if (!validPrice(saved)||!validPrice(latest)||saved!==latest) return null;
  return Object.fromEntries(screenerTrendKeys.map(key=>{
    const anchor=anchors[key];
    return [key,validPrice(anchor)?finite((latest/anchor-1)*100):null];
  })) as ScreenerTrendReturns;
}
