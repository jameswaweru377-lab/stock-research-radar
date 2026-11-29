import type { Metadata } from "next";
import { WatchlistPanel } from "@/components/watchlist-panel";
import { getStockProvider } from "@/lib/data/provider";

export const metadata: Metadata = { title: "Watchlist" };

export default async function WatchlistPage() {
  const stocks = (await getStockProvider().listStocks()).data ?? [];
  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <p className="eyebrow">Personal research</p>
        <h1 className="font-semibold tracking-tight">Your watchlist</h1>
        <p className="muted">Follow saved US companies, see their latest evidence and track possible developments. Your saved symbols stay in this browser unless you opt into account backup.</p>
      </header>
      <WatchlistPanel stocks={stocks} />
    </div>
  );
}
