import type { Metadata } from "next";
import Link from "next/link";
import { BacktestReport } from "../../components/backtest-report";
import { OnlineBacktest } from "../../components/online-backtest";
import { CrossStockWalkForwardPanel } from "../../components/cross-stock-walk-forward-panel";
import { TechnicalValidationSummary } from "../../components/technical-validation";
import { ScoreValidation } from "../../components/score-validation-panel";
import { PriceReplay } from "../../components/price-replay";
import report from "../../../quant/demo_report.json";

export const metadata: Metadata = { title: "Strategy lab" };
const money = (value: string) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value));
const pct = (value: string) => (Number(value) * 100).toFixed(2) + "%";
const regimes: Record<string, string> = { insufficient_data: "Insufficient data", risk_on: "Risk-on trend", risk_off: "Risk-off trend", neutral: "Neutral", volatile: "High volatility" };

export default function StrategyLab() {
  const equity = report.equity_curve.map(row => Number(row.equity));
  const min = Math.min(...equity);
  const max = Math.max(...equity);
  const span = max - min || 1;
  const points = equity.map((value, i) => `${(i / Math.max(1, equity.length - 1) * 640).toFixed(1)},${(150 - (value - min) / span * 130).toFixed(1)}`).join(" ");
  const metrics = [
    ["Starting equity", money(report.initial_equity)],
    ["Ending equity", money(report.ending_equity)],
    ["Strategy return", pct(report.total_return)],
    ["Benchmark return", pct(report.benchmark_return)],
    ["Observed drawdown", pct(report.max_drawdown)],
    ["Hypothetical fills", String(report.fills.length)],
  ];
  return (
    <article className="space-y-5">
      <header className="radar-page-heading">
        <div className="space-y-2">
          <p className="eyebrow">Quantitative research</p>
          <h1>Strategy lab</h1>
          <p className="muted">Run a historical evaluation with secure owner access, inspect offline research reports, or review the bundled synthetic demonstration. No real order submissions.</p>
        </div>
        <div className="flex flex-wrap gap-2"><Link href="/history" className="control inline-flex items-center">Import historical data</Link><Link href="/portfolio" className="control inline-flex items-center">Paper portfolio</Link><Link href="/data-coverage" className="control inline-flex items-center">Data coverage</Link></div>
      </header>
      <ScoreValidation />
      <PriceReplay />
      <TechnicalValidationSummary />
      <OnlineBacktest />
      <CrossStockWalkForwardPanel />
      <BacktestReport />
      <section className="panel p-5 space-y-3" aria-label="Simulation status">
        <div className="flex flex-wrap gap-2">
          <span className="badge" data-status="demo">Synthetic demo only</span>
          <span className="badge">Live execution disabled</span>
        </div>
        <h2 className="font-semibold text-xl">Long-only illustrative strategy</h2>
        <p className="muted">Constructed daily observations over {report.provenance.session_count} synthetic session labels, {report.provenance.first_session} to {report.provenance.as_of}. Numbers below are reproducible demonstration output, not historical investment returns or a forecast.</p>
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-3">
          {metrics.map(([label,value]) => <div key={label} className="rounded-xl bg-[var(--surface)] p-4"><p className="muted text-xs">{label}</p><p className="text-xl font-semibold tracking-tight mt-1 tabular-nums">{value}</p></div>)}
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <section className="panel space-y-4 p-5">
          <div className="flex flex-wrap justify-between gap-2">
            <div><p className="eyebrow">Synthetic equity</p><h2 className="text-xl font-semibold">Simulated portfolio curve</h2></div>
            <span className="badge" data-status="demo">Demo</span>
          </div>
          <div className="flex justify-between muted text-xs"><span>Observed range {money(String(min))} to {money(String(max))}</span><span>USD</span></div>
          <svg viewBox="0 0 640 170" role="img" aria-label={`Synthetic simulated portfolio value, ${money(report.initial_equity)} to ${money(report.ending_equity)}. Scale shows only the observed range.`} className="w-full text-[var(--accent)]" preserveAspectRatio="none">
            {[20,63,106,150].map(y=><line key={y} x1="0" y1={y} x2="640" y2={y} stroke="var(--line)" strokeDasharray="4 4" />)}
            <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>
          </svg>
          <div className="flex justify-between muted text-xs"><time>{report.provenance.first_session}</time><time>{report.provenance.as_of}</time></div>
          <p className="muted text-sm">Benchmark: {report.provenance.benchmark_symbol} (synthetic close-to-close series). The illustrative strategy underperformed this synthetic benchmark; the test does not establish an investable edge.</p>
        </section>
        <section className="panel space-y-4 p-5">
          <div><p className="eyebrow">Regime evidence</p><h2 className="text-xl font-semibold">Fixture classifications</h2></div>
          {Object.entries(report.regime_counts).map(([key,count]) => <div key={key}><div className="flex justify-between text-sm gap-3"><span>{regimes[key] ?? key}</span><strong>{count}</strong></div><div className="radar-bar mt-2"><span style={{width:`${count/report.provenance.session_count*100}%`}} /></div></div>)}
          <p className="muted text-xs">These labels are assigned with 5/20-day means and recent realized volatility. No current market regime is inferred.</p>
        </section>
      </div>
      <section className="panel p-5 space-y-4">
        <h2 className="text-xl font-semibold">Independent risk gates</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {[["Drawdown pause", "15%"], ["Maximum position", pct(report.risk_config.max_position)], ["Maximum sector", pct(report.risk_config.max_sector)]].map(([label,value]) => <div key={label} className="rounded-xl border border-[var(--line)] p-4"><p className="muted text-xs">{label}</p><p className="text-2xl font-semibold">{value}</p></div>)}
        </div>
        <p>Risk checks include liquidity, data integrity, connection state, cash, a kill switch and approval tied to each exact proposed simulated fill. The 15% drawdown threshold is a pause trigger, not a guaranteed maximum loss.</p>
        <p className="muted text-sm">Modeled commissions: {money(report.total_fees)}. Modeled slippage: {money(report.total_slippage)}. Demo halt: {report.halted_on ?? "None triggered"}. No live broker connection exists.</p>
      </section>
      <section className="panel p-5 space-y-3">
        <h2 className="text-xl font-semibold">Method and limitations</h2>
        <ul className="list-disc pl-5 space-y-2 muted">{report.limitations.map(item=><li key={item}>{item}</li>)}</ul>
        <p className="text-sm muted break-words">Fixture: {report.provenance.dataset} · {report.provenance.source}</p>
        <p className="text-sm muted">Run locally: <code>python -m quant --approve-demo</code>. By default, the offline engine rejects all simulated proposals without explicit demo approval.</p>
      </section>
    </article>
  );
}
