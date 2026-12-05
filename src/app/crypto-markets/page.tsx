import type { Metadata } from "next";
import { TerminalMarketTabs } from "@/components/terminal-market-tabs";
import { CryptoMarketWorkspace } from "@/components/crypto-market-workspace";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title:"Cryptocurrencies" };
export default function CryptoMarketsPage() {
  return <div className="space-y-4">
    <TerminalMarketTabs market="crypto"/>
    <CryptoMarketWorkspace />
  </div>;
}
