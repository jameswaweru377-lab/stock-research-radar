"use client";
import { useRouter } from "next/navigation";
import { MoverSides } from "./market-movers";
import type { MarketListing } from "../lib/market/listing-browser";

const asMovers = (list: MarketListing[]) => list.map(row => ({ symbol: row.symbol, name: row.name, exchange: row.exchange, price: row.session!.close, change: 0, percentChange: row.session!.change!, volume: row.session!.volume, turnover: null, splitAdjusted: false }));
/** The Rising / Falling bars from saved listings; a click opens the stock's page. */
export function MoverBars({ up, down }: { up: MarketListing[]; down: MarketListing[] }) {
  const router = useRouter();
  return <MoverSides gainers={asMovers(up)} losers={asMovers(down)} hideWhy onSelect={symbol => router.push("/stocks/" + encodeURIComponent(symbol))}/>;
}
