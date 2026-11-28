"use client";
import { useRef, useState } from "react";
import { MAX_REPORT_BYTES, parseBacktestReport, type ParsedBacktestReport } from "../lib/backtest-report";
const dollars = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
const percent = (n: number | null) => n === null ? "Unavailable" : (n * 100).toFixed(2) + "%";
const scalar = (n: number | null) => n === null ? "Unavailable" : n.toFixed(2);
const researchReasons: Record<string,string> = {
  insufficient_folds: "Too few completed test periods.",
  insufficient_filled_sides: "Too few simulated buys and sells.",
  drawdown_threshold_breached: "The loss-from-peak threshold was breached.",
  nonpositive_oos_return: "The strategy did not earn a positive return in the test periods.",
  nonpositive_or_undefined_oos_sharpe: "Risk-adjusted test returns were not positive or could not be calculated.",
  historical_source_not_independently_verified: "The historical source and exchange-session coverage were not independently verified.",
  point_in_time_universe_not_verified: "The investable universe at each historical date was not verified.",
  synthetic_input: "This example uses constructed observations, not market returns.",
};
export function BacktestReport() {
  const [report, setReport] = useState<ParsedBacktestReport | null>(null);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const version = useRef(0);
  async function load(file: File | undefined) {
    const current = ++version.current;
    setReport(null); setError("");
    if (!file) return;
    try {
      if (file.size > MAX_REPORT_BYTES) throw new Error("Choose a JSON report smaller than 2 MB.");
      const parsed = parseBacktestReport(await file.text());
      if (current === version.current) setReport(parsed);
    } catch (e) { if (current === version.current) setError(e instanceof Error ? e.message : "Report could not be read."); }
  }
  return <section className="panel p-5 space-y-4" aria-labelledby="walk-forward-title">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="eyebrow">Imported research evidence</p><h2 id="walk-forward-title" className="text-xl font-semibold">Walk-forward report viewer</h2></div><span className="badge">Browser only</span></div>
    <p className="muted text-sm">Run the offline Python research CLI on authorized daily OHLCV for an asset and benchmark. Import its version 1 JSON report below. The report stays in this tab, is cleared when you leave, and is not independently verified by the website.</p>
    <div className="flex flex-wrap items-center gap-3"><label htmlFor="backtest-report-file" className="text-sm font-semibold">Choose a report JSON</label><input ref={input} id="backtest-report-file" className="control max-w-full" type="file" accept=".json,application/json" onChange={e => void load(e.target.files?.[0])}/><button className="control" onClick={() => { version.current++; setReport(null); setError(""); if (input.current) input.current.value = ""; }}>Clear report</button></div>
    {error && <p role="alert" className="rounded-lg bg-[var(--surface)] p-3">Report not accepted: {error}</p>}
    {!report && !error && <p className="muted text-sm">No report loaded. The example below remains synthetic-only.</p>}
    {report && <ReportView report={report}/>}
  </section>;
}
export function ReportView({report: r, online = false}: {report: ParsedBacktestReport; online?: boolean}) {
  const values = r.curve.flatMap(p => [p.equity, p.bench]); const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const series = (key: "equity" | "bench") => r.curve.map((p,i) => `${i/(r.curve.length-1)*640},${150-(p[key]-min)/span*130}`).join(" ");
  const rows = [["Total return", percent(r.strategy.total), percent(r.benchmark.total)], ["Compound annual growth (CAGR)", percent(r.strategy.cagr), percent(r.benchmark.cagr)], ["Annualized volatility", percent(r.strategy.volatility), percent(r.benchmark.volatility)], ["Return relative to volatility (Sharpe)", scalar(r.strategy.sharpe), scalar(r.benchmark.sharpe)], ["Maximum observed drawdown", percent(r.strategy.drawdown), percent(r.benchmark.drawdown)], ["Ending equity", dollars(r.strategy.ending), dollars(r.benchmark.ending)]];
  return <div className="space-y-4 border-t border-[var(--line)] pt-4" aria-live="polite">
    <div className="flex flex-wrap gap-2"><span className="badge" data-status="imported">{r.status === "synthetic" ? "Synthetic imported report" : online ? "Connected historical data · Unverified completeness" : "Historical import · Unverified"}</span><span className="badge">{r.mechanicalPass ? "Mechanical checks passed" : "Rejected by evaluation checks"}</span><span className="badge">Not research-qualified</span></div>
    <h3 className="text-lg font-semibold">{r.asset} vs {r.benchmarkSymbol}</h3>
    <p className="muted break-words text-sm">Source: {r.source} · {r.adjustment} · {r.sessions} observed sessions · {r.first} to {r.last}<br/>Source retrieval: {r.importedAt}. Universe evidence: {r.universe}. Source dataset hash: {r.sha}</p>
    <div className="overflow-x-auto" role="region" aria-label="Strategy and benchmark metrics" tabIndex={0}><table className="data-table"><thead><tr><th>Metric</th><th>Strategy</th><th>Benchmark</th></tr></thead><tbody>{rows.map(([label,a,b])=><tr key={label}><th scope="row">{label}</th><td>{a}</td><td>{b}</td></tr>)}</tbody></table></div>
    <p className="text-sm muted">Hypothetical fills: {r.fillCount} · Cumulative turnover: {percent(r.turnover)} · Modeled costs: {dollars(r.costs)} · Drawdown halt: {r.haltedOn ?? "Not triggered"}.</p>
    <div className="rounded-xl border border-[var(--line)] p-4 space-y-2"><p className="text-sm font-semibold">Out-of-sample equity curve</p><p className="muted text-xs">USD range {dollars(min)} to {dollars(max)}. Solid: strategy; dashed: benchmark.</p><svg className="w-full" viewBox="0 0 640 170" role="img" aria-label="Strategy and benchmark out-of-sample equity curves.">{[20,63,106,150].map(y=><line key={y} x1="0" y1={y} x2="640" y2={y} stroke="var(--line)" strokeDasharray="4 4"/>)}<polyline points={series("equity")} stroke="var(--accent)" strokeWidth="2.5" fill="none"/><polyline points={series("bench")} stroke="var(--sub)" strokeWidth="2" strokeDasharray="5 4" fill="none"/></svg><div className="flex justify-between text-xs muted"><span>{r.curve[0].date}</span><span>{r.curve.at(-1)?.date}</span></div></div>
    <div className="overflow-x-auto" role="region" aria-label="Walk-forward folds" tabIndex={0}><table className="data-table"><thead><tr>{["Train dates", "Test dates", "Fast / slow", "Test return", "Fills"].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{r.folds.map(f=><tr key={f.testStart}><td>{f.trainStart} to {f.trainEnd}</td><td>{f.testStart} to {f.testEnd}</td><td>{f.selected.join(" / ") || "Cash"}</td><td>{percent(f.testReturn)}</td><td>{f.fills}</td></tr>)}</tbody></table></div>
    {r.reasons.length>0 && <div><h3 className="font-semibold">Why this is not research-qualified</h3><ul className="list-disc pl-5 muted text-sm">{r.reasons.map((reason,i)=><li key={i}>{researchReasons[reason] ?? reason}</li>)}</ul></div>}
    <div><h3 className="font-semibold">Evidence limitations</h3><ul className="list-disc pl-5 muted text-sm">{r.limitations.map((reason,i)=><li key={i}>{reason}</li>)}</ul></div>
  </div>;
}
