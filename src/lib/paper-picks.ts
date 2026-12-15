/**
 * Paper picks: pretend buys that you track for facts only (entry, now, profit or loss, worst drop).
 * No real money, no orders, no predictions. Stored only in the person's own browser.
 */
export const paperPicksKey = "radar.paper-picks.v1";
export const MAX_PICKS = 200;
export type PickMode = "long" | "day";
export type Pick = {
  id: string; symbol: string; mode: PickMode;
  entryPrice: number; entryAt: string; tradingDay: string;
  lastPrice: number; lastAt: string; lowPrice: number; highPrice: number;
  alertPct: number | null; alerted: boolean;
  status: "open" | "closed";
  exitPrice?: number; exitAt?: string; closeReason?: "you" | "day-end";
};

const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const stamp = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));

const nyParts = (d: Date) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
};
export const nyDay = (d: Date) => nyParts(d).day;

export function parsePicks(raw: string | null): Pick[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter((p): p is Pick => !!p && typeof p === "object" && typeof p.id === "string" && /^[A-Z][A-Z0-9.-]{0,14}$/.test(p.symbol)
      && (p.mode === "long" || p.mode === "day") && positive(p.entryPrice) && positive(p.lastPrice) && positive(p.lowPrice) && positive(p.highPrice)
      && stamp(p.entryAt) && stamp(p.lastAt) && typeof p.tradingDay === "string" && (p.status === "open" || p.status === "closed")
      && (p.alertPct === null || positive(p.alertPct))).slice(0, MAX_PICKS);
  } catch { return []; }
}

export function openPick(picks: readonly Pick[], input: { symbol: string; mode: PickMode; price: number; now: Date; alertPct?: number | null }): Pick[] {
  if (!positive(input.price)) return [...picks];
  const at = input.now.toISOString();
  const pick: Pick = {
    id: `${input.symbol}-${input.now.getTime()}`, symbol: input.symbol, mode: input.mode,
    entryPrice: input.price, entryAt: at, tradingDay: nyDay(input.now),
    lastPrice: input.price, lastAt: at, lowPrice: input.price, highPrice: input.price,
    alertPct: input.alertPct && input.alertPct > 0 && input.alertPct < 100 ? input.alertPct : null, alerted: false, status: "open",
  };
  return [pick, ...picks].slice(0, MAX_PICKS);
}

/** Record a newly seen price for every open pick of this symbol. */
export function markPicks(picks: readonly Pick[], symbol: string, price: number, now: Date): Pick[] {
  if (!positive(price)) return [...picks];
  return picks.map(p => {
    if (p.symbol !== symbol || p.status !== "open") return p;
    const low = Math.min(p.lowPrice, price), high = Math.max(p.highPrice, price);
    const alerted = p.alerted || (p.alertPct !== null && (price / p.entryPrice - 1) * 100 <= -p.alertPct);
    return { ...p, lastPrice: price, lastAt: now.toISOString(), lowPrice: low, highPrice: high, alerted };
  });
}

export function closePick(picks: readonly Pick[], id: string, price: number, now: Date, reason: "you" | "day-end" = "you"): Pick[] {
  return picks.map(p => p.id === id && p.status === "open" && positive(price)
    ? { ...p, status: "closed", exitPrice: price, exitAt: now.toISOString(), closeReason: reason } : p);
}

/** Today-only picks close when the trading day ends, at the last price we actually saw. */
export function closeEndedDayPicks(picks: readonly Pick[], now: Date): Pick[] {
  const { day, minutes } = nyParts(now);
  return picks.map(p => {
    if (p.status !== "open" || p.mode !== "day") return p;
    const over = p.tradingDay !== day || minutes >= 16 * 60;
    return over ? { ...p, status: "closed", exitPrice: p.lastPrice, exitAt: p.lastAt, closeReason: "day-end" as const } : p;
  });
}

export const pickResultPct = (p: Pick) => ((p.status === "closed" ? p.exitPrice ?? p.lastPrice : p.lastPrice) / p.entryPrice - 1) * 100;
/** Biggest fall below the entry price, as a negative percentage (0 if it never went below). */
export const pickWorstDropPct = (p: Pick) => Math.min(0, (p.lowPrice / p.entryPrice - 1) * 100);

export function summarize(picks: readonly Pick[]) {
  const closed = picks.filter(p => p.status === "closed");
  const results = closed.map(pickResultPct);
  const wins = results.filter(r => r > 0).length;
  const avg = results.length ? results.reduce((a, b) => a + b, 0) / results.length : null;
  return { closed: closed.length, wins, avgPct: avg };
}
