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
        <h1 className="text-4xl font-semibold tracking-tight">Watchlist</h1>
        <p className="muted">Starts with 11 demo research profiles. Changes stay in this browser and are lost if you clear its site data.</p>
      </header>
      <WatchlistPanel stocks={stocks} />
    </div>
  );
}
