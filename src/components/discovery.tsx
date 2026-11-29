"use client";

import Link from "next/link";
import { CompanyLogo } from "./company-logo";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { DiscoveryResponse } from "../lib/sec/discovery-catalog";
import styles from "./discovery.module.css";

const dateTime = (value: string) => Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }) + " UTC" : "Unavailable";

export function DiscoveryResults({ result }: { result: DiscoveryResponse }) {
  if (result.status !== "ok") return <section className="panel p-5" role="status">
    <h2 className="font-semibold">Discovery unavailable</h2><p className="muted mt-2">{result.reason}</p>
  </section>;
  return <section className="space-y-3" aria-labelledby="discovery-results">
    <div className="panel p-4 space-y-2">
      <div className={styles.resultHeading}>
        <div><h2 id="discovery-results" className="text-xl font-semibold">{result.matches.toLocaleString("en-US")} {result.matches === 1 ? "match" : "matches"} for “{result.query}”</h2>
          <p className="muted text-sm">Showing {result.results.length} of {result.matches.toLocaleString("en-US")} matches, ordered by text relevance, not an investment ranking.</p></div>
        <span className="badge">{result.coverage.eligibleCount.toLocaleString("en-US")} eligible associations</span>
      </div>
      <p className="muted text-sm">{result.coverage.uniqueIssuers.toLocaleString("en-US")} distinct SEC filers; {result.coverage.sourceRows.toLocaleString("en-US")} source rows considered. {result.coverage.ambiguousTickers.toLocaleString("en-US")} conflicting ticker associations excluded.</p>
      <p className="muted text-xs">Source: <a className="underline" href={result.sourceUrl} target="_blank" rel="noreferrer">{result.source}</a> · retrieved {dateTime(result.retrievedAt)} · SEC does not guarantee current accuracy or scope.</p>
    </div>
    {result.results.length === 0 ? <p className="panel p-5" role="status">No eligible associations matched this search. This does not establish that a security is unlisted.</p>
      : <div className="panel studio-scroll" role="region" tabIndex={0} aria-label="SEC listing associations">
        <table className="data-table">
          <thead><tr>{["Ticker", "Company / issuer", "Exchange", "CIK", "Research coverage", "Open profile"].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{result.results.map(row => <tr key={row.symbol}>
            <th scope="row"><Link className={styles.symbol} href={`/discover/${encodeURIComponent(row.symbol)}`}><CompanyLogo symbol={row.symbol} size={23}/> {row.symbol}</Link></th>
            <td className="font-semibold">{row.name}</td><td>{row.exchange}</td><td className="tabular-nums">{row.cik}</td>
            <td><span className="badge" data-status={row.curated ? "ok" : undefined}>{row.curated ? "Curated research" : "Discovery only"}</span></td>
            <td><div className={styles.resultActions}><Link className="control" href={`/discover/${encodeURIComponent(row.symbol)}`}>View SEC association</Link>
              {row.curated && <Link className="control" href={`/stocks/${encodeURIComponent(row.symbol)}`}>Open tracked research</Link>}</div></td>
          </tr>)}</tbody>
        </table>
      </div>}
  </section>;
}
export function DiscoverySearch({initialQuery=""}:{initialQuery?:string}) {
  const [query, setQuery] = useState(initialQuery);
  const [result, setResult] = useState<DiscoveryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const search = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = query.trim();
    if (text.length < 2 || text.length > 80) {
      setResult({ status: "error", reason: "Search with at least two characters." });
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setResult(null);
    try {
      const response = await fetch("/api/discover?q=" + encodeURIComponent(text), { cache: "no-store", signal: controller.signal });
      const payload = await response.json() as DiscoveryResponse;
      if (controller.signal.aborted) return;
      if (response.ok && payload.status === "ok") setResult(payload);
      else if (payload.status === "unavailable" || payload.status === "error") setResult(payload);
      else setResult({ status: "unavailable", reason: "Discovery could not load the SEC catalog." });
    } catch {
      if (!controller.signal.aborted) setResult({ status: "unavailable", reason: "Discovery could not load the SEC catalog." });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };
  return <div className="space-y-4">
    <form className={`panel ${styles.searchForm}`} onSubmit={search}>
      <label className="grid gap-2 font-semibold" htmlFor="discovery-query">Ticker or issuer name
        <input id="discovery-query" className="control" type="search" value={query} onChange={e => setQuery(e.target.value)} minLength={2} maxLength={80} placeholder="e.g. AAPL or Apple" required autoComplete="off" />
      </label>
      <button className="action" type="submit" disabled={loading || query.trim().length < 2}>{loading ? "Searching…" : "Search SEC catalog"}</button>
    </form>
    {loading ? <p className="panel p-5" role="status">Checking the cached or authorized SEC catalog…</p>
      : result ? <DiscoveryResults result={result}/> : <p className="panel p-5 muted">Enter a ticker or company name to find up to 30 matching associations. Searches do not trigger news, price or company-score assessments.</p>}
  </div>;
}

export function DiscoveryHistoryForm({ symbol, start, end, enabled }: { symbol: string; start: string; end: string; enabled: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const download = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !enabled) return;
    const formData = new FormData(event.currentTarget);
    const from = String(formData.get("start") ?? ""), until = String(formData.get("end") ?? "");
    const fromMs = Date.parse(from), untilMs = Date.parse(until);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(until) || from < "2016-01-01" || until > end ||
      !Number.isFinite(fromMs) || !Number.isFinite(untilMs) || untilMs < fromMs || untilMs - fromMs > 1095 * 86_400_000) {
      setMessage("Select completed US market dates from 2016 onward with no more than 1096 calendar days including both endpoints.");
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage("Retrieving authorized historical data…");
    try {
      const params = new URLSearchParams({ symbol, start: from, end: until });
      const response = await fetch("/api/market/history?" + params, { signal: controller.signal, cache: "no-store" });
      if (controller.signal.aborted) return;
      if (!response.ok || !response.headers.get("content-type")?.includes("text/csv")) {
        let reason = "Historical IEX data could not be retrieved for this symbol and date range.";
        try { const body = await response.json() as { reason?: string }; if (typeof body.reason === "string") reason = body.reason; } catch {}
        setMessage(reason);
        return;
      }
      const csv = await response.blob();
      if (controller.signal.aborted) return;
      const objectUrl = URL.createObjectURL(csv);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `${symbol}-IEX-split-adjusted-${from}-${until}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      setMessage("CSV download requested. The source is Alpaca IEX, not consolidated market coverage.");
    } catch {
      if (!controller.signal.aborted) setMessage("Historical IEX data could not be retrieved.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  return <form action="/api/market/history" method="get" onSubmit={download} className="space-y-3">
    <input type="hidden" name="symbol" value={symbol}/>
    <div className={styles.dates}>
      <label className="grid gap-1 text-sm font-semibold">Start date<input className="control" type="date" name="start" defaultValue={start} min="2016-01-01" max={end} required disabled={!enabled || busy}/></label>
      <label className="grid gap-1 text-sm font-semibold">End date<input className="control" type="date" name="end" defaultValue={end} min="2016-01-01" max={end} required disabled={!enabled || busy}/></label>
    </div>
    <button className="action" type="submit" disabled={!enabled || busy}>{busy ? "Preparing CSV…" : "Download historical CSV"}</button>
    {!enabled && <p className="muted text-sm" role="status">Historical IEX export is not configured on the server. No market-data request was made.</p>}
    {message && <p className="muted text-sm" role="status">{message}</p>}
  </form>;
}
