"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { riskEvidence, openingVolatility, type RiskFlags } from "../lib/market/confirmed-risk";
import { marketSessionOpen } from "../lib/studio/market-session";

type Row = {
  coveragePct: number | null;
  symbol: string;
  flags: RiskFlags;
  asOf: string | null;
  relativeVolume: number | null;
  gap: number | null;
  openingHigh: number | null;
  openingLow: number | null;
  vwapDistance: number | null;
};
type Payload = { status: string; rows: Row[]; asOf: string | null };

function useObservations(symbols: string[], history: boolean) {
  const key = [...new Set(symbols)].sort().join(",");
  const [state, setState] = useState<{ key: string; payload: Payload } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    let busy = false;
    const poll = async () => {
      if (busy || controller.signal.aborted) return;
      if (!marketSessionOpen(new Date())) {
        setState(null);
        return;
      }
      if (document.visibilityState !== "visible") return;
      busy = true;
      try {
        const response = await fetch("/api/market/risk-observations?" + new URLSearchParams({
          symbols: key,
          history: history ? "1" : "0",
        }), { cache: "no-store", signal: controller.signal });
        const payload = await response.json() as Payload;
        if (!controller.signal.aborted) {
          setState(response.ok && payload.status === "ok" ? { key, payload } : null);
        }
      } catch {
        if (!controller.signal.aborted) setState(null);
      } finally {
        busy = false;
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 15000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [key, history]);

  const payload = state?.key === key ? state.payload : null;
  const age = now - Date.parse(payload?.asOf ?? "");
  const live = marketSessionOpen(new Date(now));
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(now));
  const hour = Number(parts.find(part => part.type === "hour")?.value);
  const minute = Number(parts.find(part => part.type === "minute")?.value);
  const clockC = live ? openingVolatility(0, (hour * 60 + minute - 570) * 60000) : null;

  return { rows: payload && live && age >= 0 && age <= 75000 ? payload.rows : [], clockC };
}

const coverage = (value: number | null | undefined) =>
  value == null ? "IEX coverage unavailable" : value < 100 ? "Low IEX coverage (" + value.toFixed(1) + "%)" : "IEX coverage 100%";
const keys = ["B", "C", "F"] as const;
const pct = (value: number | null) => value === null ? "Unavailable" : value.toFixed(2) + "%";

export function RiskState({ value }: { value: boolean | null }) {
  if (value === true) {
    return <span className="terminal-risk-state" data-state="active">
      <span className="terminal-risk-alert" aria-hidden="true">!</span>
      Active
    </span>;
  }
  return <span className="terminal-risk-state" data-state={value === false ? "clear" : "unavailable"}>
    {value === false ? "Not observed" : "Unavailable"}
  </span>;
}

export function BeforeYouBuy({ symbol, onCollapse }: { symbol: string; onCollapse?: () => void }) {
  const { rows, clockC } = useObservations([symbol], false);
  const row = rows[0];
  const flags: RiskFlags = {
    B: row?.flags.B ?? null,
    C: clockC,
    F: row?.flags.F ?? null,
  };

  return <section className="panel radar-before-you-buy" aria-label="Before you buy">
    <header className="radar-before-you-buy-header">
      <div>
        <h2 className="font-semibold text-sm">Before you buy</h2>
        <p className="muted text-xs">Risk observations</p>
      </div>
      {onCollapse && <button type="button" className="radar-risk-collapse" aria-label="Collapse risk observations"
        aria-expanded={true} title="Minimize risk observations" onClick={onCollapse}>−</button>}
    </header>
    <p className="muted radar-before-you-buy-copy">
      Closed IEX one-minute bars. VWAP uses IEX volume. Historical results are not verified for live trading.
    </p>
    <ul className="radar-before-you-buy-list">
      {keys.map(key => <li key={key}>
        <div className="radar-before-you-buy-row">
          <strong>{riskEvidence[key].label}</strong>
          <RiskState value={flags[key]}/>
        </div>
        {flags[key] === true && <p className="muted">{riskEvidence[key].effect}</p>}
      </li>)}
    </ul>
    <p className="muted radar-before-you-buy-footnote">
      {row?.asOf ? "Closed through " + new Date(row.asOf).toLocaleTimeString() : "No current IEX minute observation."}
      {" "}{coverage(row?.coveragePct)}. No observed flag does not mean risk-free.
    </p>
  </section>;
}

export function RiskObservationPanel({ symbol, collapsed, onToggle }: {
  symbol: string;
  collapsed: boolean;
  onToggle: () => void;
}) {
  return <aside className="radar-chart-analysis" data-collapsed={collapsed}>
    {collapsed
      ? <button type="button" className="radar-risk-expand" aria-label="Expand risk observations"
          aria-expanded={false} title="Expand risk observations" onClick={onToggle}>
          <span aria-hidden="true">›</span>
          <span>Risk</span>
        </button>
      : <BeforeYouBuy symbol={symbol} onCollapse={onToggle}/>}
  </aside>;
}

export function InPlayToday({ symbols }: { symbols: string[] }) {
  const { rows, clockC } = useObservations(symbols, true);
  const ranked = rows
    .filter(row => row.relativeVolume !== null)
    .sort((a, b) => b.relativeVolume! - a.relativeVolume! || a.symbol.localeCompare(b.symbol));
  const method = "Relative volume compares the opening five minutes with the prior 14 sessions on IEX.";

  return <section className="panel p-4" aria-label="In play today">
    <header className="terminal-in-play-heading">
      <h2 className="font-semibold">In play today</h2>
      <span className="terminal-info-dot" role="img" aria-label="Opening activity method" title={method}>i</span>
    </header>
    <p className="muted text-xs">
      Opening activity for current movers. Not market-wide or a return forecast. {ranked.length} ranked; missing inputs are excluded.
    </p>
    {ranked.length ? <div className="studio-scroll">
      <table className="data-table text-xs">
        <thead><tr>
          <th>Symbol</th><th>Relative volume</th><th>Opening range (USD)</th><th>Gap</th>
          <th>IEX-volume VWAP distance (approximation)</th><th>IEX coverage</th><th>Risk observations</th>
        </tr></thead>
        <tbody>{ranked.map(row => <tr key={row.symbol}>
          <th><Link href={"/stocks/" + encodeURIComponent(row.symbol)}>{row.symbol}</Link></th>
          <td>{row.relativeVolume!.toFixed(2)}×</td>
          <td>{row.openingLow === null || row.openingHigh === null ? "Unavailable" : row.openingLow.toFixed(2) + " / " + row.openingHigh.toFixed(2)}</td>
          <td>{pct(row.gap)}</td>
          <td>{pct(row.vwapDistance)}</td>
          <td>{coverage(row.coveragePct)}</td>
          <td>{keys.map(key => <span key={key} className="block">
            {riskEvidence[key].label}: <RiskState value={key === "C" ? clockC : row.flags[key]}/>
          </span>)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="muted mt-3">No verified opening activity yet.</p>}
    {rows.filter(row => row.relativeVolume === null).length > 0 && <p className="muted text-xs">
      Unranked: {rows.filter(row => row.relativeVolume === null).map(row => row.symbol + " (" + coverage(row.coveragePct) + ")").join(", ")}
    </p>}
  </section>;
}
