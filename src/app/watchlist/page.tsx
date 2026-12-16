import type { Metadata } from "next";
import { WatchlistPanel } from "@/components/watchlist-panel";
import { getStockProvider } from "@/lib/data/provider";

export const metadata: Metadata = { title: "Watchlist" };

export default async function WatchlistPage() {
  return <WatchlistPanel stocks={(await getStockProvider().listStocks()).data ?? []}/>;
}
