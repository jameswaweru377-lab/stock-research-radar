/** Outcomes and coverage for reconstructed scores. Same horizons, bands and pass rule as the live audit. */
import { DURABLE_SCORE_HORIZONS, meetsScoreCoverage } from "./score-validation";

type Bar = { date: string; close: number };
type Session = { session: string; companies: { symbol: string; score: number | null }[] };
/** [session, symbol, score, stock return %, SPY return %] */
export type OutcomeRow = [string, string, number, number, number];
export type BackfillFile = {
  version: 1; model: "durable-v2.2-pit"; reconstructed: true; generatedAt: string; priceSource: string;
  sessions: Session[]; outcomes: Record<string, OutcomeRow[]>;
  /** Symbols whose missing SEC figures were filled in from the same filing (see score-backfill-patch.ts). */
  derivations?: Record<string, string[]>;
};
const BANDS = ["0-49", "50-74", "75-100"] as const;
const bandOf = (n: number) => n >= 75 ? "75-100" : n >= 50 ? "50-74" : "0-49";
const DAY = 86_400_000;

/** Mirrors the live entry rule: the live capture runs the morning after a session, and the
 * window starts at the first close strictly after that capture day. */
export function backfillOutcomes(sessions: Session[], bars: Record<string, Bar[]>): Record<string, OutcomeRow[]> {
  const spy = bars.SPY ?? [];
  const index = Object.fromEntries(Object.entries(bars).map(([s, rows]) => [s, new Map(rows.map(r => [r.date, r.close]))]));
  const out: Record<string, OutcomeRow[]> = {};
  for (const h of DURABLE_SCORE_HORIZONS) {
    out[h] = [];
    for (const { session, companies } of sessions) {
      const captureDay = new Date(Date.parse(session) + DAY).toISOString().slice(0, 10);
      const entry = spy.findIndex(b => b.date > captureDay);
      if (entry < 0 || entry + h >= spy.length) continue; // pending
      const [a, b] = [spy[entry], spy[entry + h]];
      for (const c of companies) {
        if (c.score === null) continue;
        const s0 = index[c.symbol]?.get(a.date), s1 = index[c.symbol]?.get(b.date);
        if (!s0 || !s1) continue; // unavailable
        out[h].push([session, c.symbol, c.score, (s1 / s0 - 1) * 100, (b.close / a.close - 1) * 100]);
      }
    }
  }
  return out;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
function validRow(r: unknown): r is OutcomeRow {
  return Array.isArray(r) && r.length === 5 && typeof r[0] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r[0]) && typeof r[1] === "string" &&
    Number.isInteger(r[2]) && r[2] >= 0 && r[2] <= 100 && finite(r[3]) && finite(r[4]) && r[3] >= -100 && r[4] >= -100;
}

export type BackfillSummary = {
  model: "durable-v2.2-pit"; reconstructed: true; generatedAt: string; priceSource: string;
  derivations: Record<string, string[]>;
  firstSession: string | null; lastSession: string | null; sessions: number; scored: number; unscored: number;
  horizons: { sessions: number; count: number; distinctCaptureSessions: number; distinctSymbols: number; meanExcessReturn: number | null; coverageMet: boolean;
    bands: { band: string; count: number; meanReturn: number | null; meanBenchmarkReturn: number | null; meanExcessReturn: number | null; positiveExcessCount: number }[] }[];
};

/** Validates the stored file and recomputes every aggregate, so a stored summary can't claim coverage it lacks. */
export function summarizeBackfill(file: unknown): BackfillSummary | null {
  const f = file as BackfillFile;
  if (!f || f.version !== 1 || f.model !== "durable-v2.2-pit" || f.reconstructed !== true || typeof f.generatedAt !== "string" ||
      typeof f.priceSource !== "string" || !Array.isArray(f.sessions) || typeof f.outcomes !== "object" || !f.outcomes) return null;
  const known = new Set(f.sessions.map(s => s.session));
  const all = f.sessions.flatMap(s => Array.isArray(s.companies) ? s.companies : []);
  const mean = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  const horizons = DURABLE_SCORE_HORIZONS.map(h => {
    const rows = f.outcomes[h];
    if (!Array.isArray(rows) || !rows.every(validRow) || rows.some(r => !known.has(r[0]))) return null;
    const bands = BANDS.map(band => {
      const rs = rows.filter(r => bandOf(r[2]) === band);
      return { band, count: rs.length, meanReturn: mean(rs.map(r => r[3])), meanBenchmarkReturn: mean(rs.map(r => r[4])), meanExcessReturn: mean(rs.map(r => r[3] - r[4])), positiveExcessCount: rs.filter(r => r[3] > r[4]).length };
    });
    const counted = { count: rows.length, distinctCaptureSessions: new Set(rows.map(r => r[0])).size, distinctSymbols: new Set(rows.map(r => r[1])).size, bands };
    return { sessions: h, ...counted, meanExcessReturn: mean(rows.map(r => r[3] - r[4])), coverageMet: meetsScoreCoverage(counted) };
  });
  if (horizons.some(h => h === null)) return null;
  const kinds = ["capex", "revenueConflict", "liabilities", "shares", "netIncome"];
  const derivations = Object.fromEntries(Object.entries(f.derivations ?? {}).filter(([k, v]) => /^[A-Z.]{1,6}$/.test(k) && Array.isArray(v) && v.every(x => kinds.includes(x))));
  const dates = [...known].sort();
  return { model: f.model, reconstructed: true, generatedAt: f.generatedAt, priceSource: f.priceSource, derivations, firstSession: dates[0] ?? null, lastSession: dates.at(-1) ?? null,
    sessions: dates.length, scored: all.filter(c => c.score !== null).length, unscored: all.filter(c => c.score === null).length, horizons: horizons as BackfillSummary["horizons"] };
}
