"use client";

import { useRef, useState } from "react";
import type { AlpacaCorporateActionResult } from "../lib/market/alpaca-corporate-actions";

type View = { symbol: string; status: "idle" | "loading" | "unavailable" | "disabled" } |
  { symbol: string; status: "result"; result: AlpacaCorporateActionResult };

export function AlpacaCorporateActions({ symbol }: { symbol: string }) {
  const [view, setView] = useState<View>({ symbol, status: "idle" });
  const requested = useRef(false);
  const current = view.symbol === symbol ? view : { symbol, status: "idle" as const };
  async function lookup() {
    if (requested.current) return;
    requested.current = true;
    setView({ symbol, status: "loading" });
    try {
      const response = await fetch("/api/account/research/corporate-actions?symbol=" + encodeURIComponent(symbol), { cache: "no-store", credentials: "same-origin", redirect: "error", signal: AbortSignal.timeout(20000) });
      if (!response.ok) { setView({ symbol, status: "unavailable" }); return; }
      const data = await response.json() as AlpacaCorporateActionResult;
      if (data.symbol !== symbol) { setView({ symbol, status: "unavailable" }); return; }
      if (data.status === "disabled") { setView({ symbol, status: "disabled" }); return; }
      if (!["ok", "partial", "empty", "unavailable"].includes(data.status) || !Array.isArray(data.events)) { setView({ symbol, status: "unavailable" }); return; }
      setView({ symbol, status: "result", result: data });
    } catch { setView({ symbol, status: "unavailable" }); }
    finally { requested.current = false; }
  }
  const result = current.status === "result" ? current.result : null;
  return <section className="panel space-y-3 p-4" aria-label="Provider-reported corporate actions">
    <div>
      <p className="eyebrow">Optional private evidence</p>
      <h2 className="text-lg font-semibold">Corporate actions</h2>
      <p className="muted text-sm">Check the past 365 days of provider process dates for {symbol}. This checks a bounded set of reported actions, including dividends, splits and reorganizations. It does not establish a complete action history or alter price returns or research scores.</p>
    </div>
    {current.status === "idle" && <button type="button" className="control" onClick={() => void lookup()}>Check Alpaca corporate actions</button>}
    {current.status === "loading" && <p role="status" className="muted text-sm">Checking authorized provider data…</p>}
    {current.status === "disabled" && <p role="status" className="muted text-sm">Unavailable: private, opt-in corporate-action access is not enabled.</p>}
    {current.status === "unavailable" && <p role="status" className="muted text-sm">Unavailable: owner access, the requested stock or provider data could not be verified. No automatic retry.</p>}
    {result && <>
      <p role="status" className="text-sm">{result.reason}</p>
      <p className="muted text-xs">{result.source} · Process dates {result.start} to {result.end} · Retrieved {result.retrievedAt ?? "Unavailable"} · <a href="https://docs.alpaca.markets/us/reference/corporateactions-1" target="_blank" rel="noreferrer" className="underline">Provider coverage</a></p>
      {result.events.length > 0 && <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Corporate actions table">
        <table className="data-table">
          <caption className="sr-only">Provider-reported corporate action records for {symbol}</caption>
          <thead><tr><th scope="col">Action</th><th scope="col">Process date</th><th scope="col">Reported date</th><th scope="col">Reported terms</th></tr></thead>
          <tbody>{result.events.map(event => <tr key={event.id}>
            <th scope="row">{event.type}</th><td>{event.processDate}</td>
            <td>{event.effectiveDate ? <>{event.effectiveDate} ({event.effectiveDateKind})</> : "Unavailable"}{event.payableDate && <div className="muted text-xs">Payable {event.payableDate}</div>}</td>
            <td>{event.newRate !== null && event.oldRate !== null ? `${event.newRate} for ${event.oldRate}` : event.cashRateUsd !== null ? `$${event.cashRateUsd} / share` : "Unavailable"}{event.relatedSymbol && <div className="muted text-xs">Related ticker: {event.relatedSymbol}</div>}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <p className="muted text-xs">Provider reporting may lag announcements. The date is not proof that an event occurred, and a related ticker does not establish continuous security identity. Verify with issuer filings.</p>
    </>}
  </section>;
}
