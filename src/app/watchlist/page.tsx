import type { Metadata } from "next";
import { WatchlistPanel } from "@/components/watchlist-panel";
import { getStockProvider } from "@/lib/data/provider";

export const metadata: Metadata = { title: "Watchlist" };

export default async function WatchlistPage() {
  const stocks = (await getStockProvider().listStocks()).data ?? [];
  return (
    <div className="space-y-5">
      <header className="space-y-2">

        <h1 className="sr-only">Watchlist</h1>
      </header>
      <WatchlistPanel stocks={stocks} />
    </div>
  );
}
