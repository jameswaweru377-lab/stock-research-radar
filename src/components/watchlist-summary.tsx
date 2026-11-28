"use client";

import Link from "next/link";
import { useWatchlist } from "@/lib/use-watchlist";

export function WatchlistSummary({ coveredSymbols }: { coveredSymbols: string[] }) {
  const tracked = useWatchlist();
  const count = coveredSymbols.filter(symbol => tracked.includes(symbol)).length;

  return (
    <div className="panel radar-stat">
      <p className="muted text-sm font-medium">Your watchlist</p>
      <p className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums">{count}</p>
      <Link href="/watchlist" className="mt-1.5 inline-block text-sm font-medium underline">Manage saved companies</Link>
    </div>
  );
}
