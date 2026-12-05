import type { Metadata } from "next";
import { CryptoMarketWorkspace } from "@/components/crypto-market-workspace";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title:"Cryptocurrencies" };
export default function CryptoMarketsPage() {
  return <CryptoMarketWorkspace />;
}
