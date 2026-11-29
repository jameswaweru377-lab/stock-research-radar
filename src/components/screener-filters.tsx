"use client";

import { useEffect, useState } from "react";
import type { StockSummary } from "@/lib/data/types";
import type { AlpacaQuote } from "@/lib/market/alpaca";
import { sortKeys, screenStocks, type ScreenFilters } from "@/lib/screener";
import { SavedScreenPicker } from "./saved-screen-picker";
import { StockTable } from "./stock-table";
import { StockCards } from "./stock-cards";
import { EvidenceSummary, ResearchEvidenceTable, ResearchFocus, evidenceRows, type EvidenceFilter } from "./research-evidence-table";
import { useStudioEvidence } from "./use-studio-evidence";
import { mergeScreenerQuote, mergeScreenerPerformance } from "@/lib/market/screener-quotes";
import type { PerformanceEvidence } from "@/lib/studio/types";

const sortLabels = ["Ticker", "Company", "Sector", "Price", "1y return"];
type QuoteStatus = "loading" | "ok" | "stale" | "unavailable";

export function ScreenerFilters({ stocks, initialQuery }: { stocks: StockSummary[]; initialQuery: string }) {
  const [filters, setFilters] = useState<ScreenFilters>({ query: initialQuery });
  const [view, setView] = useState<"research" | "table" | "cards">("research");
  const [evidenceFilter, setEvidenceFilter] = useState<EvidenceFilter>("all");
  const reading = useStudioEvidence();
  const [quotes, setQuotes] = useState<Record<string, AlpacaQuote>>({});
  const [quoteStatus, setQuoteStatus] = useState<QuoteStatus>("loading");
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [history, setHistory] = useState<Record<string, PerformanceEvidence>>({});
  const [historyStatus, setHistoryStatus] = useState<"loading" | "done" | "unavailable">("loading");
  const symbols = stocks.map(stock => stock.symbol).join(",");

  useEffect(() => {
    let active = true;
    let inFlight = false;
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await fetch("/api/market/quotes?symbols=" + encodeURIComponent(symbols), { cache: "no-store" });
        const payload = await response.json() as { status?: string; quotes?: Record<string, AlpacaQuote>; retrievedAt?: string };
        if (!active) return;
        if (!response.ok || payload.status !== "ok" || !payload.quotes || !payload.retrievedAt || !Number.isFinite(Date.parse(payload.retrievedAt)) || Object.keys(payload.quotes).length === 0) {
          setQuoteStatus(current => current === "ok" || current === "stale" ? "stale" : "unavailable");
          return;
        }
        setQuotes(payload.quotes);
        setLastUpdated(payload.retrievedAt);
        setQuoteStatus("ok");
      } catch {
        if (active) setQuoteStatus(current => current === "ok" || current === "stale" ? "stale" : "unavailable");
      } finally {
        inFlight = false;
      }
    };
    void refresh();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [symbols]);

  useEffect(() => {
    if (!symbols) return;
    const controller = new AbortController();
    let inFlight = false;
    let lastAttempt = 0;
    const loadHistory = async () => {
      if (inFlight || controller.signal.aborted) return;
      inFlight = true;
      lastAttempt = Date.now();
      try {
        const response = await fetch("/api/market/performance?symbols=" + encodeURIComponent(symbols), { cache: "no-store", signal: controller.signal });
        const payload = await response.json() as { status?: string; performance?: Record<string, PerformanceEvidence> };
        if (!response.ok || !payload.performance) throw new Error("History unavailable");
        if (!controller.signal.aborted) {
          setHistory(payload.performance);
          setHistoryStatus(payload.status === "ok" ? "done" : "unavailable");
        }
      } catch {
        if (!controller.signal.aborted) {
          setHistory(current => Object.fromEntries(Object.entries(current).map(([symbol, evidence]) => [
            symbol, evidence.latestClose === null ? evidence : { ...evidence, status: "stale" as const, reason: "History refresh failed; showing last received observations." },
          ])));
          setHistoryStatus("unavailable");
        }
      } finally { inFlight = false; }
    };
    void loadHistory();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadHistory();
    }, 3_600_000);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastAttempt >= 3_600_000) void loadHistory();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [symbols]);

  const marketStocks = stocks.map(stock => mergeScreenerPerformance(
    mergeScreenerQuote(stock, quotes[stock.symbol], lastUpdated, quoteStatus === "stale"), history[stock.symbol],
  ));
  const rows = screenStocks(marketStocks, filters);
  const visibleCount = view === "research" ? evidenceRows(rows, reading, evidenceFilter).length : rows.length;
  const metric = filters.sortKey === "price" ? "price" : "return1y";
  const available = rows.filter(row => row[metric].data !== null && Number.isFinite(row[metric].data)).length;
  const stale = rows.filter(row => row.price.status === "stale").length;
  const staleReturns = rows.filter(row => row.return1y.status === "stale").length;
  const availableReturns = rows.filter(row => row.return1y.data !== null).length;
  const historyText = historyStatus === "loading" ? "Loading completed daily history…"
    : historyStatus === "unavailable" ? (staleReturns ? "IEX history refresh unavailable · showing stale return observations" : "IEX history unavailable")
    : `${availableReturns} with qualifying 1-year closes${staleReturns ? ` · ${staleReturns} stale returns` : ""} · hourly history refresh · excludes dividends`;
  const statusText = quoteStatus === "ok"
    ? "IEX latest trades · refresh every 60 seconds while visible" + (lastUpdated ? " · refreshed " + new Date(lastUpdated).toLocaleTimeString() : "")
    : quoteStatus === "stale" ? "Market feed unavailable · showing last received prices"
    : quoteStatus === "loading" ? "Connecting to market data…"
    : "IEX feed unavailable · no verified quotes received";

  return (
    <div className="studio-grid" data-layout="main-aside">
      <div className="studio-stack">
      <EvidenceSummary stocks={stocks} reading={reading} title="Automatic research shortlist"/>
      <div className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-sm font-medium">Symbol or company<input className="control min-w-0" type="search" maxLength={80} value={filters.query ?? ""} onChange={e => setFilters({ ...filters, query: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">Sector<select className="control min-w-0" value={filters.sector ?? ""} onChange={e => setFilters({ ...filters, sector: e.target.value })}>
          <option value="">All sectors</option>{stocks.map(stock => stock.sector).filter((sector, index, all) => all.indexOf(sector) === index).sort().map(sector => <option key={sector}>{sector}</option>)}
        </select></label>
        <label className="grid gap-1 text-sm font-medium">Sort by<select className="control min-w-0" value={filters.sortKey ?? (view === "research" ? "" : "symbol")} onChange={e => setFilters({ ...filters, sortKey: sortKeys.find(key => key === e.target.value) })}>
          {view === "research" && <option value="">Research priority (highest first)</option>}
          {sortKeys.map((key, index) => <option value={key} key={key}>{sortLabels[index]}</option>)}
        </select></label>
        <label className="grid gap-1 text-sm font-medium">Order<select className="control min-w-0" disabled={view === "research" && !filters.sortKey} value={filters.direction ?? "asc"} onChange={e => setFilters({ ...filters, direction: e.target.value === "desc" ? "desc" : "asc" })}>
          <option value="asc">Ascending</option><option value="desc">Descending</option>
        </select></label>
      </div>
      <div className="panel studio-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div aria-live="polite">
          <p className="font-semibold">{visibleCount} of {stocks.length} research profiles</p>
          <p className="muted text-sm">{available} with {metric === "price" ? "a USD quote" : "1y return data"} · {statusText}{stale > 0 ? ` · ${stale} stale quotes` : ""}</p>
          <p className="muted text-sm">{historyText}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="control text-sm" onClick={() => {setFilters({}); setEvidenceFilter("all");}}>Clear filters</button>
          <div role="group" aria-label="Results layout" className="flex flex-wrap gap-1 border border-[var(--line)] rounded-md p-1">
            <button className={view === "research" ? "action text-sm" : "control text-sm"} type="button" aria-pressed={view === "research"} onClick={() => setView("research")}>Research</button>
            <button className={view === "table" ? "action text-sm" : "control text-sm"} type="button" aria-pressed={view === "table"} onClick={() => setView("table")}>Table</button>
            <button className={view === "cards" ? "action text-sm" : "control text-sm"} type="button" aria-pressed={view === "cards"} onClick={() => setView("cards")}>Cards</button>
          </div>
        </div>
      </div>
      {view === "research" && <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Evidence status
        <select className="control" value={evidenceFilter} onChange={event => setEvidenceFilter(event.target.value as EvidenceFilter)}>
          <option value="all">All evidence</option><option value="assessed">Evidence assessed</option><option value="review">Under review</option><option value="incomplete">Evidence incomplete</option>
        </select>
      </label>}
      </div>
      {view === "research" ? <ResearchEvidenceTable stocks={rows} reading={reading} filter={evidenceFilter} rankFirst={!filters.sortKey}/> : view === "table" ? <StockTable stocks={rows} empty="No research names match these filters." /> : <StockCards stocks={rows} />}
      <SavedScreenPicker filters={filters} onLoad={setFilters} />
      </div>
      <ResearchFocus reading={reading}/>
    </div>
  );
}
