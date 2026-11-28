"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { researchProfiles } from "../lib/data/seed";
import type { ParsedBacktestReport } from "../lib/backtest-report";
import { ReportView } from "./backtest-report";

type Readiness = "unchecked" | "checking" | "ready" | "unavailable";
const route = "/api/account/research/evaluate";

export function OnlineBacktest() {
  const [symbol, setSymbol] = useState(researchProfiles[0].symbol);
  const [confirmed, setConfirmed] = useState(false);
  const [readiness, setReadiness] = useState<Readiness>("unchecked");
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<ParsedBacktestReport | null>(null);

  async function check() {
    setReadiness("checking"); setMessage("");
    try {
      const result = await fetch(route, { method: "GET", credentials: "same-origin", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000) });
      const data = await result.json();
      if (result.ok && data.status === "ready" && data.liveExecution === false) {
        setReadiness("ready");
        setMessage("Owner verified. The historical feed and research backend will be checked when you run a test.");
      } else {
        setReadiness("unavailable");
        setMessage(typeof data.message === "string" ? data.message : "Online evaluation is not ready.");
      }
    } catch {
      setReadiness("unavailable"); setMessage("Could not check readiness. You can still import an offline report.");
    }
  }

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmed || running || readiness !== "ready") return;
    setRunning(true); setReport(null); setMessage(""); setConfirmed(false);
    try {
      const response = await fetch(route, {
        method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol, authorized: true, confirm_research_only: true }),
        signal: AbortSignal.timeout(57_000),
      });
      const data = await response.json();
      if (response.ok && data.status === "ok" && data.liveExecution === false && data.report?.status === "historical_import_unverified" && data.report.asset === symbol && data.report.benchmarkSymbol === "SPY") {
        setReport(data.report);
        setMessage("Evaluation completed. Review the results and evidence limitations below before drawing conclusions.");
      } else {
        setMessage(typeof data.message === "string" ? data.message : "Historical evaluation could not complete.");
        if ([401,403,503].includes(response.status)) setReadiness("unavailable");
      }
    } catch { setMessage("No report was received. The service may be temporarily unavailable. Try later or import an offline report."); }
    finally { setRunning(false); }
  }

  return <section className="panel space-y-4 p-5" aria-labelledby="online-research-title">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="eyebrow">Connected historical research</p><h2 id="online-research-title" className="text-xl font-semibold">Test a strategy on real prices</h2></div>
      <span className="badge">Research only · No live execution</span>
    </div>
    <p className="muted text-sm">Test one research company on up to three years of split-adjusted, daily US stock prices from Alpaca IEX. The system selects among three preset moving-average strategies, tests them on later periods, models trading costs, and compares results against SPY, an exchange-traded fund tracking the S&amp;P 500 index of large US companies. A 15% drawdown pause blocks new simulated buys, but cannot guarantee losses remain below 15%.</p>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="control" disabled={readiness === "checking" || running} onClick={() => void check()}>{readiness === "checking" ? "Checking..." : "Check secure access"}</button>
      <Link href="/account" className="control inline-flex items-center">Owner account</Link>
      <span className="text-sm muted">{readiness === "ready" ? "Owner verified" : readiness === "checking" ? "Verifying account" : readiness === "unavailable" ? "Online evaluation unavailable" : "Check secure access before testing"}</span>
    </div>
    <form onSubmit={run} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">Research company
          <select className="control" value={symbol} disabled={running} onChange={e => { setSymbol(e.target.value); setConfirmed(false); setReport(null); }}>
            {researchProfiles.map(profile => <option key={profile.symbol} value={profile.symbol}>{profile.symbol} · {profile.name}</option>)}
          </select>
        </label>
        <div className="grid gap-1 text-sm font-semibold">Comparison (set automatically)
          <span className="control inline-flex items-center">SPY · S&amp;P 500 ETF</span>
        </div>
      </div>
      <label className="flex gap-3 items-start text-sm"><input type="checkbox" className="mt-1" checked={confirmed} disabled={running || readiness !== "ready"} onChange={e => setConfirmed(e.target.checked)}/><span>I confirm that this market data is authorized for this research use, including sending the historical price and volume observations to the project&apos;s private research service. I understand that this is a simulation only, not an order or investment recommendation.</span></label>
      <button type="submit" className="control font-semibold" disabled={!confirmed || running || readiness !== "ready"}>{running ? "Evaluating price history..." : "Run historical test"}</button>
    </form>
    <p role="status" className="text-sm muted">{running ? "Loading matching daily observations and testing out-of-sample results. This may take up to a minute." : message}</p>
    <p className="muted text-xs">The historical feed represents IEX observations, not consolidated market activity. Missing dates or unacceptable coverage block evaluation. Exchange-calendar completeness, dividends and the historical investable universe are not independently verified. The result does not establish an investable edge and stays in this tab only.</p>
    {report && <><p className="font-semibold text-sm">Historical evaluation for {report.asset}</p><ReportView report={report} online/></>}
  </section>;
}
