import evidence from "../lib/data/technical-validation-summary.json";

function percent(value: number | null, signed = false) {
  return value === null ? "Unavailable" : (signed && value > 0 ? "+" : "") + (value * 100).toFixed(2) + "%";
}
const number = (value: number | null) => value === null ? "Unavailable" : value.toFixed(2);
const money = (value: number) => new Intl.NumberFormat("en-US", { style:"currency", currency:"USD" }).format(value);

export function TechnicalValidationSummary() {
  const e = evidence;
  const comparisons = [e.strategy, e.assetBuyHold, e.spyBuyHold];
  const rows = [
    ["Total return", ...comparisons.map(m => percent(m.return,true))],
    ["Annualized growth (CAGR)", ...comparisons.map(m => percent(m.cagr,true))],
    ["Largest observed loss from peak", ...comparisons.map(m => percent(m.drawdown))],
    ["Annualized volatility", ...comparisons.map(m => percent(m.volatility))],
    ["Risk-adjusted return (Sharpe)", ...comparisons.map(m => number(m.sharpe))],
  ];
  return <section className="panel space-y-4 p-5" aria-labelledby="price-validation-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="eyebrow">Historical research · Price-only rule</p>
        <h2 id="price-validation-title" className="text-xl font-semibold">Did the price signal outperform holding?</h2>
      </div>
      <span className="badge" data-status="unavailable">Strategy rejected</span>
    </div>
    <p className="text-sm">The test for {e.asset} lost money and underperformed both passive comparisons after modeled trading costs. It beat both comparisons in <strong>{e.foldsBeatingBoth} of {e.folds.length}</strong> test folds. This rejects the tested rule, not the company as a potential research subject.</p>
    <div className="flex flex-wrap gap-2">
      <span className="badge">{e.observations} matched daily observations</span>
      <span className="badge">{e.folds.length} complete test folds</span>
      <span className="badge">No real trades</span>
    </div>
    <div className="overflow-x-auto" role="region" aria-label="Price-signal strategy comparisons" tabIndex={0}>
      <table className="data-table">
        <thead><tr><th>Measure</th><th>Tested rule</th><th>{e.asset} hold</th><th>{e.benchmark} hold</th></tr></thead>
        <tbody>{rows.map(([label,...values]) => <tr key={label}><th scope="row">{label}</th>{values.map((v,i)=><td key={i} className="tabular-nums">{v}</td>)}</tr>)}</tbody>
      </table>
    </div>
    <p className="text-sm muted">Each portfolio started with hypothetical USD 10,000 and a 10% target holding, using identical entry sizing and trading cost assumptions. The passive comparisons hold their shares and cash without strategy-driven exits; actual allocation weights can drift. SPY tracks the S&amp;P 500 index.</p>
    <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
      {[
        ["Hypothetical filled sides", String(e.filledSides)],
        ["Modeled rule costs", money(e.modeledCosts)],
        ["Rule turnover", percent(e.turnover)],
        ["15% drawdown pause", e.haltedOn ?? "Not triggered"],
      ].map(([label,value])=><div key={label} className="rounded-lg border border-[var(--line)] p-3"><p className="muted text-xs">{label}</p><p className="font-semibold text-sm tabular-nums">{value}</p></div>)}
    </div>
    <details className="rounded-lg border border-[var(--line)] p-3 space-y-3">
      <summary className="cursor-pointer font-semibold text-sm">View the {e.folds.length} test periods and threshold decisions</summary>
      <p className="text-sm muted">The rule required a close above the 50-session moving average, the 20-session average above the 50-session average, and a 63-session return advantage over SPY of at least 0, 2 or 5 percentage points. The threshold was picked using only the preceding 252-session training window; each subsequent 63-session test period held the choice fixed.</p>
      <div className="overflow-x-auto" role="region" aria-label="Test fold results" tabIndex={0}><table className="data-table">
        <thead><tr><th>Test dates</th><th>Selected threshold</th><th>Rule</th><th>{e.asset} hold</th><th>{e.benchmark} hold</th></tr></thead>
        <tbody>{e.folds.map(f=><tr key={f.testStart}><td>{f.testStart} to {f.testEnd}</td><td>{f.selectedThreshold===null ? "Cash signal" : `${(f.selectedThreshold*100).toFixed(0)} pp`}</td><td>{percent(f.strategyReturn,true)}</td><td>{percent(f.assetReturn,true)}</td><td>{percent(f.spyReturn,true)}</td></tr>)}</tbody>
      </table></div>
    </details>
    <p className="muted text-xs">Source: {e.source}. Retrieved {e.retrievedAt.slice(0,10)} {e.retrievedAt.slice(11,16)} UTC. Source window {e.firstSession} to {e.lastSession}; tests {e.folds[0].testStart} to {e.folds.at(-1)?.testEnd}. {e.unusedTailSessions} trailing observations were excluded because they did not form a complete test fold.</p>
    <p className="muted text-sm">The evidence is historical, but source accuracy, split adjustments, exchange-session completeness and a survivorship-free market universe are not independently verified. Simulated next-open fills assume 0.05% half-spread, 0.10% slippage, and 0.05% commission per filled side; dividends, taxes and currency conversion are excluded. The 15% pause cannot guarantee a maximum loss.</p>
    <p className="text-sm font-semibold">This result does not validate the composite research score, prove an investment edge, or establish future performance. Historical point-in-time SEC fundamentals and news are not included.</p>
  </section>;
}
