"use client";

import Link from "next/link";
import { useWatchlist } from "@/lib/use-watchlist";
import type { StockSummary } from "@/lib/data/types";
import { EvidenceSummary, ResearchEvidenceTable, WatchlistNews } from "./research-evidence-table";
import { useStudioEvidence } from "./use-studio-evidence";

export function WatchlistPanel({ stocks }: { stocks: StockSummary[] }) {
  const symbols = useWatchlist();
  const reading = useStudioEvidence();
  const bySymbol = new Map(stocks.map(stock => [stock.symbol, stock]));
  const tracked = symbols.flatMap(symbol => {
    const stock = bySymbol.get(symbol);
    return stock ? [stock] : [];
  });
  return <div className="studio-grid" data-layout="main-aside">
    <div className="studio-stack">
      <EvidenceSummary stocks={tracked} reading={reading} title="Your saved research"/>
      {tracked.length ? <ResearchEvidenceTable stocks={tracked} reading={reading} saved/> : <p className="panel studio-card" role="status">Your watchlist is empty. Open the screener to add a company.</p>}
      <div className="panel studio-card"><p className="studio-meta">Saved in this browser. Optional account backup is available for your own watchlist.</p><div className="flex flex-wrap gap-2"><Link href="/screener" className="action">+ Add company</Link><Link href="/account" className="control">Account &amp; sync</Link></div></div>
    </div>
    <WatchlistNews stocks={tracked} reading={reading}/>
  </div>;
}
