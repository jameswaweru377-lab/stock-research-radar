import type { Metadata } from "next";
import { WatchlistPanel } from "@/components/watchlist-panel";
import { getStockProvider } from "@/lib/data/provider";

export const metadata: Metadata = { title: "Watchlist" };

export default async function WatchlistPage({searchParams}:{searchParams:Promise<{research?:string|string[]}>}) {
  const [params,stocks]=await Promise.all([searchParams,getStockProvider().listStocks()]);
  const selected=typeof params.research==="string"&&/^[A-Z][A-Z0-9.\-]{0,14}$/.test(params.research)?params.research:undefined;
  return <WatchlistPanel stocks={stocks.data??[]} researchSymbol={selected}/>;
}
