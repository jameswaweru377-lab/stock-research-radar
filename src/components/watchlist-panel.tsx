"use client";

import Link from "next/link";
import { useState } from "react";
import { useWatchlist, importBrowserWatchlist } from "@/lib/use-watchlist";
import type { StockSummary } from "@/lib/data/types";
import { EvidenceSummary, ResearchEvidenceTable, WatchlistNews } from "./research-evidence-table";
import { useStudioEvidence } from "./use-studio-evidence";

export function WatchlistPanel({ stocks }: { stocks: StockSummary[] }) {
  const symbols = useWatchlist();
  const [message,setMessage]=useState("");
  const reading = useStudioEvidence();
  const bySymbol = new Map(stocks.map(stock => [stock.symbol, stock]));
  const tracked = symbols.flatMap(symbol => {
    const stock = bySymbol.get(symbol);
    return stock ? [stock] : [];
  });
  return <div className="radar-reference-watchlist">
    <div className="radar-reference-kpis" aria-label="Watchlist summary"><div><span>Saved symbols</span><strong>{symbols.length}</strong><small>Your account watchlist</small></div><div><span>Research coverage</span><strong>{tracked.length}</strong><small>Saved companies in the research directory</small></div><div><span>Coverage pending</span><strong>{symbols.length-tracked.length}</strong><small>Saved symbols without a research profile</small></div></div>
    <div className="studio-grid" data-layout="main-aside">
    <div className="studio-stack">
      <div className="terminal-watchlist-toolbar">
        <span className="muted text-xs font-normal">{tracked.length} tracked · {symbols.length} saved</span>
        <Link href="/screener" className="action">+ Add company</Link>
      </div>
      {symbols.filter(symbol => !bySymbol.has(symbol)).length > 0 && <details className="terminal-research-details">
        <summary>Saved symbols without research coverage</summary>
        <ul>{symbols.filter(symbol => !bySymbol.has(symbol)).map(symbol => <li key={symbol}><Link href={"/stocks/" + encodeURIComponent(symbol)} className="studio-link">{symbol}</Link></li>)}</ul>
      </details>}
      {tracked.length ? <ResearchEvidenceTable stocks={tracked} reading={reading} saved/> : <p className="panel studio-card" role="status">Your watchlist is empty. Open the screener to add a company.</p>}
      <details className="terminal-research-details"><summary>Research coverage &amp; sync</summary>
        <EvidenceSummary stocks={tracked} reading={reading} title="Your saved research"/>
        <p className="studio-meta">Saved to your signed-in account. Browser lists are never imported automatically.</p>
        <button className="control" onClick={async()=>{if(window.confirm("Import your existing browser watchlist into your account?"))setMessage(await importBrowserWatchlist()||"Browser list imported.");}}>Import previous browser watchlist</button><p role="status">{message}</p>
        <Link href="/account" className="control">Account &amp; sync</Link>
      </details>
    </div>
    <WatchlistNews stocks={tracked} reading={reading}/>
  </div></div>;
}
