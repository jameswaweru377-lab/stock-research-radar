import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CryptoMarketWorkspace } from "@/components/crypto-market-workspace";
import { cryptoPairFromSlug } from "@/lib/market/crypto-market";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title:"Cryptocurrency Chart" };
export default async function CryptoChartPage({params}: {params:Promise<{pair:string}>}) {
  const symbol=cryptoPairFromSlug((await params).pair);
  if(!symbol)notFound();
  return <CryptoMarketWorkspace key={symbol} chartSymbol={symbol}/>;
}
