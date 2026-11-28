import { describe, it, expect } from "vitest";
import { parseBacktestReport } from "./backtest-report";
const m = { initial_equity: "10000", ending_equity: "10100", total_return: "0.01", cagr: "0.12", annualized_volatility: "0.1", sharpe: null, max_drawdown: "0.01" };
const report = () => ({ schema_version: 1, report_type: "historical_walk_forward", live_execution: false, status: "synthetic", asset: "SYNTH", benchmark: "BENCH", research_qualified: false, mechanical_pass: false,
  provenance: { source: "Synthetic unit fixture", retrieved_at: "2024-02-01T00:00:00Z", adjustment_method: "split_adjusted", currency: "USD", sha256: "f".repeat(64), first_session: "2024-01-01", as_of: "2024-01-31", session_count: 22, user_attested_authorized: true },
  universe: { status: "absent", complete_universe_verified: false }, strategy: m, benchmark_metrics: m,
  folds: [{ train_start: "2024-01-01", train_end: "2024-01-29", test_start: "2024-01-30", test_end: "2024-01-31", train_sessions: 20, test_sessions: 2, selected: [2,4], test_return: "0.01", test_fills: 1 }],
  equity_curve: [{ date: "2024-01-30", equity: "10050", benchmark_equity: "10050" }, { date: "2024-01-31", equity: "10100", benchmark_equity: "10100" }], fills: [{ signal_date: "2024-01-29", execution_date: "2024-01-30", side: "BUY" }], rejection_reasons: ["Insufficient folds"], limitations: ["Synthetic test only"], turnover: "0.1", commissions: "1", spread_cost: "1", slippage_cost: "1", halted_on: null });
const parse = (value: unknown) => parseBacktestReport(JSON.stringify(value));
describe("walk-forward result import", () => {
  it("reads a labeled research-only report", () => { const r = parse(report()); expect(r.strategy.ending).toBe(10100); expect(r.costs).toBe(3); expect(r.folds[0].selected).toEqual([2,4]); expect(r.status).toBe("synthetic"); });
  it.each([{live_execution: true}, {research_qualified: true}, {status: "verified"}, {schema_version: 2}])("rejects incompatible claims %j", change => expect(() => parse({...report(), ...change})).toThrow());
  it("rejects overlapping training and test", () => { const r=report(); r.folds[0].test_start=r.folds[0].train_end; expect(()=>parse(r)).toThrow("training/test"); });
  it("rejects same-day execution", () => { const r=report(); r.fills[0].execution_date=r.fills[0].signal_date; expect(()=>parse(r)).toThrow("chronology"); });
  it("rejects non-finite metrics", () => expect(()=>parse({...report(), strategy:{...m,cagr:"1E999"}})).toThrow("metric"));
  it("rejects reports with unverified authorization removed", () => { const r=report(); r.provenance.user_attested_authorized=false; expect(()=>parse(r)).toThrow("authorization"); });
});
