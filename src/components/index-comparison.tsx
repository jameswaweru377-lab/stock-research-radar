"use client";
import { useEffect, useState } from "react";
import type { ChartBar } from "../lib/market/chart-intervals";

export const comparisonBenchmarks = [["SPY", "S&P 500"], ["QQQ", "Nasdaq 100"]] as const;
export const comparisonPeriods = [["1 month", 21], ["3 months", 63], ["6 months", 126], ["1 year", 252]] as const;
export type ComparisonRow = { label: string; sessions: number; stock: number | null; benchmarks: (number | null)[] };

const day = (b: ChartBar) => b.timestamp.slice(0, 10);
/** Price returns over the same trading days for the stock and each benchmark.
 * Only days present in every series count, so a missing bar never shifts one window. */
export function comparisonRows(stock: readonly ChartBar[], benchmarks: readonly (readonly ChartBar[])[]): ComparisonRow[] {
  const maps = [stock, ...benchmarks].map(list => new Map(list.filter(b => b.close > 0).map(b => [day(b), b.close])));
  const shared = [...maps[0].keys()].filter(d => maps.every(m => m.has(d))).sort();
  const change = (m: Map<string, number>, from: string, to: string) => (m.get(to)! / m.get(from)! - 1) * 100;
  return comparisonPeriods.map(([label, sessions]) => {
    if (shared.length <= sessions) return { label, sessions, stock: null, benchmarks: benchmarks.map(() => null) };
    const to = shared.at(-1)!, from = shared.at(-1 - sessions)!;
    return { label, sessions, stock: change(maps[0], from, to), benchmarks: maps.slice(1).map(m => change(m, from, to)) };
  });
}

const pct = (n: number | null) => n === null ? "—" : (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";
const move = (n: number | null) => n === null || n === 0 ? undefined : n > 0 ? "up" : "down";

/** One plain sentence on the longest window that has data, against the S&P 500. */
export function comparisonSentence(symbol: string, rows: readonly ComparisonRow[]) {
  const row = [...rows].reverse().find(r => r.stock !== null && r.benchmarks[0] !== null);
  if (!row) return null;
  const gap = row.stock! - row.benchmarks[0]!;
  if (Math.abs(gap) < 0.005) return `${symbol} moved in line with the S&P 500 over ${row.label}.`;
  return `${symbol} is ${Math.abs(gap).toFixed(2)} percentage points ${gap > 0 ? "ahead of" : "behind"} the S&P 500 over ${row.label}.`;
}

type State = { key: string; bars: ChartBar[][] | null };
export function IndexComparison({ symbol, session, bars }: { symbol: string; session: string | null; bars: readonly ChartBar[] }) {
  const [state, setState] = useState<State | null>(null), key = session ?? "";
  useEffect(() => {
    if (!session) return;
    const c = new AbortController();
    void Promise.all(comparisonBenchmarks.map(([b]) => fetch("/api/market/overview-history?" + new URLSearchParams({ symbol: b, kind: "daily", session, days: "260" }), { signal: c.signal, cache: "no-store" })
      .then(r => r.ok ? r.json() : null).then(d => d?.status === "ok" && Array.isArray(d.bars) ? d.bars as ChartBar[] : null).catch(() => null)))
      .then(list => { if (!c.signal.aborted) setState({ key: session, bars: list.every(Boolean) ? list as ChartBar[][] : null }); });
    return () => c.abort();
  }, [session]);
  if (!session || !bars.length || comparisonBenchmarks.some(([b]) => b === symbol)) return null;
  const current = state?.key === key ? state : null;
  const rows = current?.bars ? comparisonRows(bars, current.bars) : [];
  const sentence = comparisonSentence(symbol, rows);
  return <section id="vs-indexes" className="radar-overview-section"><h2>Compared with the market</h2>
    {!current ? <p className="muted">Reading S&amp;P 500 and Nasdaq 100 prices…</p>
      : !current.bars || !rows.some(r => r.stock !== null) ? <p className="muted">Index fund prices are unavailable just now, so no comparison is shown.</p>
      : <>{sentence && <p>{sentence}</p>}
        <div className="overflow-x-auto" role="region" tabIndex={0} aria-label={symbol + " returns against the S&P 500 and Nasdaq 100"}>
          <table className="data-table"><thead><tr><th scope="col">Period</th><th scope="col">{symbol}</th>{comparisonBenchmarks.map(([b, name]) => <th key={b} scope="col">{name} ({b})</th>)}</tr></thead>
            <tbody>{rows.map(r => <tr key={r.label}><th scope="row">{r.label}</th><td className="tabular-nums" data-move={move(r.stock)}>{pct(r.stock)}</td>{r.benchmarks.map((v, i) => <td key={i} className="tabular-nums" data-move={move(v)}>{pct(v)}</td>)}</tr>)}</tbody></table>
        </div>
        <p className="muted">Price returns from split-adjusted daily closes to the session of {session}, using the SPY and QQQ funds for the indexes. Dividends are not included. Past returns describe the past only.</p></>}
  </section>;
}
