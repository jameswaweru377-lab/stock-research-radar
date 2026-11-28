"use client";

import { useEffect, useState } from "react";
import type { StockSummary, DataResult } from "@/lib/data/types";
import type { AlpacaQuote } from "@/lib/market/alpaca";
import { sortKeys, screenStocks, type ScreenFilters } from "@/lib/screener";
import { SavedScreenPicker } from "./saved-screen-picker";
import { StockTable } from "./stock-table";

const sortLabels = ["Ticker", "Company", "Sector", "Price", "1y return"];
type QuoteStatus = "loading" | "ok" | "stale" | "unavailable";

export function ScreenerFilters({ stocks, initialQuery }: { stocks: StockSummary[]; initialQuery: string }) {
  const [filters, setFilters] = useState<ScreenFilters>({ query: initialQuery });
  const [quotes, setQuotes] = useState<Record<string, AlpacaQuote>>({});
  const [quoteStatus, setQuoteStatus] = useState<QuoteStatus>("loading");
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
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
        if (!response.ok || payload.status !== "ok" || !payload.quotes) {
          setQuoteStatus(current => current === "ok" || current === "stale" ? "stale" : "unavailable");
          return;
        }
        setQuotes(payload.quotes);
        setLastUpdated(payload.retrievedAt ?? new Date().toISOString());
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

  const marketStocks = stocks.map(stock => {
    const quote = quotes[stock.symbol];
    if (!quote) return stock;
    const price: DataResult<number> = {
      status: quoteStatus === "stale" ? "stale" : "ok", data: quote.price, source: "Alpaca IEX", asOf: quote.asOf,
      retrievedAt: lastUpdated, adjustmentMethod: null,
      notes: ["Latest eligible trade from IEX; this is not consolidated US market data."],
    };
    return { ...stock, price };
  });
  const rows = screenStocks(marketStocks, filters);
  const metric = filters.sortKey === "price" ? "price" : "return1y";
  const available = rows.filter(row => row[metric].data !== null && Number.isFinite(row[metric].data)).length;
  const statusText = quoteStatus === "ok"
    ? "IEX prices · auto-refresh every 60 seconds" + (lastUpdated ? " · refreshed " + new Date(lastUpdated).toLocaleTimeString() : "")
    : quoteStatus === "stale" ? "Market feed unavailable · showing last received prices"
    : quoteStatus === "loading" ? "Connecting to market data…"
    : "Live prices unavailable · configure Alpaca API credentials";

  return (
    <div className="space-y-4">
      <div className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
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
      <p className="muted text-sm" aria-live="polite">{rows.length} of {stocks.length} research names · {available} with {metric === "price" ? "a USD quote" : "1y return data"} · {statusText}</p>
      <StockTable stocks={rows} empty="No research names match these filters." />
      <SavedScreenPicker filters={filters} onLoad={setFilters} />
    </div>
  );
}
