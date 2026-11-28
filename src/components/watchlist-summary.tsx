"use client";

import Link from "next/link";
import { useWatchlist } from "@/lib/use-watchlist";

export function WatchlistSummary({ coveredSymbols }: { coveredSymbols: string[] }) {
  const tracked = useWatchlist();
  const count = coveredSymbols.filter(symbol => tracked.includes(symbol)).length;

  return (
    <div className="panel radar-stat">
      <span className="radar-stat-icon" aria-hidden="true">☆</span>
      <div className="min-w-0">
        <p className="muted text-xs">Your watchlist</p>
        <p className="radar-stat-value mt-1">{count}</p>
        <Link href="/watchlist" className="muted mt-1 inline-block text-xs underline">Saved companies</Link>
      </div>
    </div>
  );
}
