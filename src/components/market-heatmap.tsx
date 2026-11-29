import Link from "next/link";
import { CompanyLogo } from "./company-logo";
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
  const visible = moves;
  const max = Math.max(1, ...visible.map((move) => Math.abs(move.change)));
  return <section className={styles.heatmap} aria-label="Tracked stock daily performance heatmap">
    <div className={styles.heading}><h3>Market pulse</h3><span>{moves.length} of {companies.length} tracked comparable</span></div>
    {visible.length ? <>
      <div className={styles.tiles}>{visible.map((move) => <Link key={move.symbol} href={`/stocks/${encodeURIComponent(move.symbol)}`} className={styles.tile} data-tone={move.change > 0 ? "positive" : move.change < 0 ? "negative" : "neutral"} style={{ backgroundColor: `color-mix(in srgb, var(--heat-color) ${Math.round(10 + 32 * Math.abs(move.change) / max)}%, var(--panel))` }} title={`${move.name} · ${benchmark?.asOf} · ${benchmark?.source} · daily split-adjusted close`}>
        <strong className={styles.pulseSymbol}><CompanyLogo symbol={move.symbol} size={19}/>{move.symbol}</strong><span>{move.change > 0 ? "+" : ""}{move.change.toFixed(2)}%</span>
      </Link>)}</div>

    </> : <p>No comparable price data available.</p>}
  </section>;
}

/** Use verified daily moves; size represents shortlist order, never portfolio weight. */
export function ResearchTreemap({ companies, benchmark, ranked }: { companies: CompanyResearch[]; benchmark: PerformanceEvidence | null; ranked: CompanyResearch[] }) {
  const candidates = ranked.length ? ranked.slice(0, 4) : [...companies].sort((a,b) => Number(b.status === "under-review") - Number(a.status === "under-review") || a.symbol.localeCompare(b.symbol)).slice(0, 4);
  const moves = new Map(comparableMoves(companies, benchmark).map(move => [move.symbol, move.change]));
  const max = Math.max(1, ...candidates.map(company => Math.abs(moves.get(company.symbol) ?? 0)));
  return <div className={styles.treemap}>
    <div className={styles.mapHeading}><h2>Research shortlist heatmap</h2><Link href="#studio-shortlist">All research →</Link></div>
    <p className={styles.mapLegend}>{ranked.length ? "Top 4 · size: research rank" : "Unscored profiles"} · Color: daily return</p>
    {candidates.length ? <div className={styles.mapGrid} data-ranked={ranked.length > 0}>{candidates.map((company,index) => {
      const change = moves.get(company.symbol);
      const trend = change === undefined || change === 0 ? "neutral" : change > 0 ? "positive" : "negative";
      return <Link className={styles.mapTile} key={company.symbol} href={`/stocks/${encodeURIComponent(company.symbol)}`} data-tone={trend} data-featured={ranked.length > 0 && index === 0} title={`${company.name} · ${benchmark?.asOf ?? "No verified close"} · ${benchmark?.source ?? "Unavailable"}`} style={{backgroundColor:`color-mix(in srgb, var(--heat-color) ${change === undefined ? 8 : Math.round(25 + 50 * Math.abs(change) / max)}%, var(--panel))`}}>
        <div className={styles.tileHeading}><strong>{company.symbol}</strong><CompanyLogo symbol={company.symbol} size={35}/></div><span className={styles.mapName}>{company.name}</span><span className={styles.mapChange}>{change === undefined ? "Unavailable" : `${change > 0 ? "+" : ""}${change.toFixed(2)}% ${change > 0 ? "↑" : change < 0 ? "↓" : ""}`}</span>
      </Link>;
    })}</div> : <p className={styles.mapEmpty}>No research profiles available.</p>}
  </div>;
}
