"use client";

import Link from "next/link";
import { useWatchlist } from "@/lib/use-watchlist";
import type { StockSummary } from "@/lib/data/types";
import { StockTable } from "./stock-table";

export function WatchlistPanel({ stocks }: { stocks: StockSummary[] }) {
  const symbols = useWatchlist();
  const bySymbol = new Map(stocks.map(stock => [stock.symbol, stock]));
  const tracked = symbols.flatMap(symbol => {
    const stock = bySymbol.get(symbol);
    return stock ? [stock] : [];
  });
  return (
    <div className="space-y-4">
      <p className="muted text-sm">{tracked.length} research names saved</p>
      <StockTable stocks={tracked} empty="Your watchlist is empty. Open the screener to add a company." />
      <Link href="/screener" className="action">Browse screener</Link>
    </div>
  );
}
