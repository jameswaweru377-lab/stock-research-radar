import { fairValue } from "../lib/sec/fair-value";
import type { SecFinancialFact } from "../lib/sec/types";
import { compactNumber, displayPrice, movement, signedValue } from "./symbol-research";

/** Disclosed cash-flow model shown beside reported facts. Hidden when inputs are missing. */
export function FairValueEstimate({ history, price, asOf }: { history: Record<string, SecFinancialFact[]>; price: number | null; asOf: string }) {
  const model = fairValue(history, price, asOf);
  if (model.status !== "ok") return <section className="radar-overview-section" id="fair-value"><h2>Fair value estimate</h2><p className="muted">Unavailable: {model.reason}</p></section>;
  return <section className="radar-overview-section" id="fair-value">
    <h2>Fair value estimate</h2>
    <dl className="radar-symbol-facts">{model.scenarios.map(s => <div key={s.label}>
      <dt>{s.label} case</dt><dd>{displayPrice(s.perShare)} USD<small className="muted block">{s.growth}% growth · {s.discount}% discount rate</small></dd>
    </div>)}</dl>
    {model.baseVsPrice !== null && <p>Base case vs last close: <strong data-move={movement(model.baseVsPrice)}>{signedValue(model.baseVsPrice, "%")}</strong></p>}
    <p className="muted">Model estimate, not a price target or advice. It discounts five years of free cash flow plus a {model.terminalGrowth}% long-run rate, starting from the {model.years.length}-year average of reported free cash flow ({compactNumber(model.baseFcf)} USD, fiscal years ending {model.years.join(", ")}). {model.growthBasis}. Net debt {compactNumber(model.netDebt)} USD; {compactNumber(model.shares)} diluted shares. Source: SEC 10-K filings.</p>
  </section>;
}
