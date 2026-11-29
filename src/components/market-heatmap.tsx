import Link from "next/link";
import type { CompanyResearch, PerformanceEvidence } from "../lib/studio/types";
import styles from "./market-heatmap.module.css";

export function comparableMoves(companies: readonly CompanyResearch[], benchmark: PerformanceEvidence | null) {
  if (!benchmark || benchmark.status !== "ok" || !benchmark.asOf || !benchmark.source) return [];
  const asOf = benchmark.asOf;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || !Number.isFinite(Date.parse(asOf)) || new Date(asOf).toISOString().slice(0, 10) !== asOf) return [];
  return companies.flatMap((company) => {
    const evidence = company.performance;
    const change = evidence.returns["1d"];
    if (evidence.status !== "ok" || evidence.asOf !== asOf || evidence.source !== benchmark.source || evidence.adjustmentMethod !== benchmark.adjustmentMethod || change === null || !Number.isFinite(change)) return [];
    return [{ symbol: company.symbol, name: company.name, change }];
  }).sort((a, b) => a.symbol.localeCompare(b.symbol));
}

export function MarketHeatmap({ companies, benchmark }: { companies: readonly CompanyResearch[]; benchmark: PerformanceEvidence | null }) {
  const moves = comparableMoves(companies, benchmark);
  const visible = moves.slice(0, 12);
  const max = Math.max(1, ...visible.map((move) => Math.abs(move.change)));
  return <section className={styles.heatmap} aria-label="Tracked stock daily performance heatmap">
    <div className={styles.heading}><h3>Market pulse</h3><span>{moves.length} of {companies.length} tracked comparable</span></div>
    {visible.length ? <>
      <div className={styles.tiles}>{visible.map((move) => <Link key={move.symbol} href={`/stocks/${encodeURIComponent(move.symbol)}`} className={styles.tile} data-tone={move.change > 0 ? "positive" : move.change < 0 ? "negative" : "neutral"} style={{ backgroundColor: `color-mix(in srgb, var(--heat-color) ${Math.round(10 + 32 * Math.abs(move.change) / max)}%, var(--panel))` }} title={move.name}>
        <strong>{move.symbol}</strong><span>{move.change > 0 ? "+" : ""}{move.change.toFixed(2)}%</span>
      </Link>)}</div>
      <p>1D split-adjusted close returns · {benchmark?.asOf} · {benchmark?.source}{moves.length > visible.length ? ` · First ${visible.length} alphabetically` : ""}. Tracked names only, not the entire market.</p>
    </> : <p>No comparable current close data available. Stale, unsupported, and mismatched evidence is excluded.</p>}
  </section>;
}
