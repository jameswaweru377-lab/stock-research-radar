import type { Metadata } from "next";
import Link from "next/link";
import { CryptoMarketWorkspace } from "@/components/crypto-market-workspace";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title:"Cryptocurrencies" };
export default function CryptoMarketsPage() {
  return <div className="space-y-4">
    <nav className="terminal-market-tabs" aria-label="Market type"><Link href="/market-analysis">🇺🇸 US Stocks</Link><Link href="/crypto-markets" aria-current="page">₿ Cryptocurrencies</Link></nav>
    <CryptoMarketWorkspace />
  </div>;
}
