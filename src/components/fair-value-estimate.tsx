import { fairValue } from "../lib/sec/fair-value";
import type { SecFinancialFact } from "../lib/sec/types";
import type { DisplayQuote } from "../lib/market/display-quote";
import { compactNumber, displayPrice } from "./symbol-research";

type Close = Pick<DisplayQuote, "price" | "date" | "source">;

/** Disclosed cash-flow model; a market comparison needs a matching completed session. */
export function FairValueEstimate({ history, close, asOf }: { history: Record<string, SecFinancialFact[]>; close: Close | null; asOf: string }) {
  const reference = close?.source === "Completed SIP session" && close.date === asOf &&
    Number.isFinite(close.price) && close.price > 0 ? close : null;
  const model = fairValue(history, reference?.price ?? null, asOf);
  if (model.status !== "ok") return <section className="radar-overview-section" id="fair-value"><h2>Fair value estimate</h2><p className="muted">Unavailable: {model.reason}</p></section>;
  const gap = model.baseVsPrice;
  return <section className="radar-overview-section" id="fair-value">
    <h2>Fair value estimate</h2>
    <dl className="radar-symbol-facts">{model.scenarios.map(s => <div key={s.label}>
      <dt>{s.label} case</dt><dd>{displayPrice(s.perShare)} USD<small className="muted block">{s.growth}% growth · {s.discount}% discount rate</small></dd>
    </div>)}</dl>
    {reference ? <p>Market close: <strong>{displayPrice(reference.price)} USD</strong> on <time dateTime={reference.date}>{reference.date}</time> ({reference.source}).
      {gap !== null && <> {gap === 0 ? "The base case is about the same as that close." : <>The base case is <strong>{Math.abs(gap).toFixed(2)}%</strong> {gap > 0 ? "above" : "below"} that close.</>}</>}
    </p> : <p className="muted">No verified close for this comparison.</p>}
    <p className="muted">Model estimate, not a price target or advice. It discounts five years of free cash flow plus a {model.terminalGrowth}% long-run rate, starting from the {model.years.length}-year average of reported free cash flow ({compactNumber(model.baseFcf)} USD, fiscal years ending {model.years.join(", ")}). {model.growthBasis}. Net debt {compactNumber(model.netDebt)} USD; {compactNumber(model.shares)} diluted shares. Source: SEC filings.</p>
  </section>;
}
