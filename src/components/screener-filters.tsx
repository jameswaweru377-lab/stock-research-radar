"use client";

import { useState } from "react";
import type { StockSummary } from "@/lib/data/types";
import { sortKeys, screenStocks, type ScreenFilters } from "@/lib/screener";
import { SavedScreenPicker } from "./saved-screen-picker";
import { StockTable } from "./stock-table";

const sortLabels = ["Ticker", "Company", "Sector", "Price", "1y return"];

export function ScreenerFilters({ stocks, initialQuery }: { stocks: StockSummary[]; initialQuery: string }) {
  const [filters, setFilters] = useState<ScreenFilters>({ query: initialQuery });
  const sectors = [...new Set(stocks.map(stock => stock.sector))].sort();
  const rows = screenStocks(stocks, filters);
  const metric = filters.sortKey === "price" ? "price" : "return1y";
  const available = rows.filter(row => row[metric].data !== null && Number.isFinite(row[metric].data)).length;

  return (
    <div className="space-y-4">
      <div className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-sm font-medium">Symbol or company<input className="control min-w-0" type="search" maxLength={80} value={filters.query ?? ""} onChange={e => setFilters({ ...filters, query: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">Sector<select className="control min-w-0" value={filters.sector ?? ""} onChange={e => setFilters({ ...filters, sector: e.target.value })}>
          <option value="">All sectors</option>{sectors.map(sector => <option key={sector}>{sector}</option>)}
        </select></label>
        <label className="grid gap-1 text-sm font-medium">Sort by<select className="control min-w-0" value={filters.sortKey ?? "symbol"} onChange={e => setFilters({ ...filters, sortKey: sortKeys.find(key => key === e.target.value) })}>
          {sortKeys.map((key, index) => <option value={key} key={key}>{sortLabels[index]}</option>)}
        </select></label>
        <label className="grid gap-1 text-sm font-medium">Order<select className="control min-w-0" value={filters.direction ?? "asc"} onChange={e => setFilters({ ...filters, direction: e.target.value === "desc" ? "desc" : "asc" })}>
          <option value="asc">Ascending</option><option value="desc">Descending</option>
        </select></label>
      </div>
      <p className="muted text-sm" aria-live="polite">{rows.length} of {stocks.length} research names · {available} with {metric === "price" ? "a USD quote" : "1y return data"} · Market refresh unavailable</p>
      <StockTable stocks={rows} empty="No research names match these filters." />
      <SavedScreenPicker filters={filters} onLoad={setFilters} />
    </div>
  );
}
