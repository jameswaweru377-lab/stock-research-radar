"use client";

import { useEffect, useState } from "react";
import type { StockSummary } from "@/lib/data/types";
import type { AlpacaQuote } from "@/lib/market/alpaca";
import { sortKeys, screenStocks, type ScreenFilters } from "@/lib/screener";
import { SavedScreenPicker } from "./saved-screen-picker";
import { StockTable } from "./stock-table";
import { StockCards } from "./stock-cards";
import { mergeScreenerQuote } from "@/lib/market/screener-quotes";

const sortLabels = ["Ticker", "Company", "Sector", "Price", "1y return"];
type QuoteStatus = "loading" | "ok" | "stale" | "unavailable";

type SearchState = { status: "idle" | "loading" | "ok" | "error"; results: StockSummary[] | null; total: number; source: string | null };

export function ScreenerFilters({ stocks, initialQuery }: { stocks: StockSummary[]; initialQuery: string }) {
  const [filters, setFilters] = useState<ScreenFilters>({ query: initialQuery });
  const [view, setView] = useState<"table" | "cards">("table");
  const [quotes, setQuotes] = useState<Record<string, AlpacaQuote>>({});
  const [quoteStatus, setQuoteStatus] = useState<QuoteStatus>("loading");
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [search, setSearch] = useState<SearchState>({ status: "idle", results: null, total: 0, source: null });

  // A typed search goes against the full SEC company list on the server (not
  // just the sample shipped to this page), so looking a company up is never
  // limited to a small hand-picked set. Debounced to avoid a request per keystroke.
  useEffect(() => {
    const query = filters.query?.trim() ?? "";
    let active = true;
    const timeout = window.setTimeout(async () => {
      if (!query) {
        if (active) setSearch({ status: "idle", results: null, total: 0, source: null });
        return;
      }
      setSearch(current => active ? { ...current, status: "loading" } : current);
      try {
        const response = await fetch("/api/stocks/search?q=" + encodeURIComponent(query), { cache: "no-store" });
        const payload = await response.json() as { status?: string; data?: StockSummary[]; total?: number; source?: string };
        if (!active) return;
        if (!response.ok || !Array.isArray(payload.data)) { setSearch({ status: "error", results: null, total: 0, source: null }); return; }
        setSearch({ status: "ok", results: payload.data, total: payload.total ?? payload.data.length, source: payload.source ?? null });
      } catch {
        if (active) setSearch({ status: "error", results: null, total: 0, source: null });
      }
    }, query ? 300 : 0);
    return () => { active = false; window.clearTimeout(timeout); };
  }, [filters.query]);

  const baseStocks = filters.query?.trim() ? (search.results ?? []) : stocks;
  const symbols = baseStocks.map(stock => stock.symbol).join(",");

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

  const marketStocks = baseStocks.map(stock => mergeScreenerQuote(stock, quotes[stock.symbol], lastUpdated, quoteStatus === "stale"));
  const rows = screenStocks(marketStocks, filters);
  const metric = filters.sortKey === "price" ? "price" : "return1y";
  const available = rows.filter(row => row[metric].data !== null && Number.isFinite(row[metric].data)).length;
  const stale = rows.filter(row => row.price.status === "stale").length;
  const statusText = quoteStatus === "ok"
    ? "IEX latest trades · refresh every 60 seconds while visible" + (lastUpdated ? " · refreshed " + new Date(lastUpdated).toLocaleTimeString() : "")
    : quoteStatus === "stale" ? "Market feed unavailable · showing last received prices"
    : quoteStatus === "loading" ? "Connecting to market data…"
    : "IEX feed unavailable · no verified quotes received";
  const searchText = filters.query?.trim()
    ? search.status === "loading" ? "Searching the full SEC company list…"
    : search.status === "error" ? "Search failed · showing nothing for this query"
    : search.status === "ok" ? "Searched " + (search.source ?? "the SEC company list") + (search.total > rows.length ? " · " + search.total + " matches, showing the first " + rows.length : "")
    : null
    : null;

  return (
    <div className="space-y-4">
      <div className="panel grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-sm font-medium">Symbol or company<input className="control min-w-0" type="search" maxLength={80} value={filters.query ?? ""} onChange={e => setFilters({ ...filters, query: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">Sector<select className="control min-w-0" value={filters.sector ?? ""} onChange={e => setFilters({ ...filters, sector: e.target.value })}>
          <option value="">All sectors</option>{stocks.map(stock => stock.sector).filter((sector, index, all) => all.indexOf(sector) === index).sort().map(sector => <option key={sector}>{sector}</option>)}
        </select></label>
        <label className="grid gap-1 text-sm font-medium">Sort by<select className="control min-w-0" value={filters.sortKey ?? "symbol"} onChange={e => setFilters({ ...filters, sortKey: sortKeys.find(key => key === e.target.value) })}>
          {sortKeys.map((key, index) => <option value={key} key={key}>{sortLabels[index]}</option>)}
        </select></label>
        <label className="grid gap-1 text-sm font-medium">Order<select className="control min-w-0" value={filters.direction ?? "asc"} onChange={e => setFilters({ ...filters, direction: e.target.value === "desc" ? "desc" : "asc" })}>
          <option value="asc">Ascending</option><option value="desc">Descending</option>
        </select></label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div aria-live="polite">
          <p className="font-semibold">{rows.length} of {baseStocks.length} research profiles</p>
          <p className="muted text-sm">{available} with {metric === "price" ? "a USD quote" : "1y return data"} · {statusText}{stale > 0 ? ` · ${stale} stale quotes` : ""}</p>
          {searchText && <p className="muted text-sm">{searchText}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="control text-sm" onClick={() => setFilters({})}>Clear filters</button>
          <div role="group" aria-label="Results layout" className="flex gap-1 rounded-full border border-[var(--line)] p-1">
            <button className={view === "table" ? "action text-sm" : "control text-sm"} type="button" aria-pressed={view === "table"} onClick={() => setView("table")}>Table</button>
            <button className={view === "cards" ? "action text-sm" : "control text-sm"} type="button" aria-pressed={view === "cards"} onClick={() => setView("cards")}>Cards</button>
          </div>
        </div>
      </div>
      {view === "table" ? <StockTable stocks={rows} empty="No research names match these filters." /> : <StockCards stocks={rows} />}
      <SavedScreenPicker filters={filters} onLoad={setFilters} />
    </div>
  );
}
