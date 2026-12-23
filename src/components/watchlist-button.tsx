"use client";

import { useState } from "react";
import { toggleWatchlist, useWatchlist } from "../lib/use-watchlist";

export function WatchlistButton({ symbol, compact = false, icon = false }: { symbol: string; compact?: boolean; icon?: boolean }) {
  const tracked = useWatchlist().includes(symbol);
  const [message, setMessage] = useState("");
  return (
    <div>
      <button type="button" className={icon ? "rk-star-button" : "control whitespace-nowrap text-sm"} aria-haspopup="dialog" onClick={async () => setMessage((await toggleWatchlist(symbol))??"")}
        aria-label={`${tracked ? "Remove" : "Add"} ${symbol} ${tracked ? "from" : "to"} watchlist`}>
        {icon ? (tracked ? "★" : "☆") : tracked ? (compact ? "Remove" : "Remove from watchlist") : (compact ? "Add" : "Add to watchlist")}
      </button>
      {message && <p role="alert" className="mt-1 text-sm">{message}</p>}
    </div>
  );
}
