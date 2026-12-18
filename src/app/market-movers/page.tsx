import type { Metadata } from "next";
import { MarketsTabs } from "@/components/markets-tabs";
import { MarketMovers } from "@/components/market-movers";
import { UpcomingIpos } from "@/components/upcoming-ipos";
import { CheapStocks } from "@/components/cheap-stocks";
import { readCheapStocks,readStrongSet } from "@/lib/market/listing-snapshot.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata: Metadata = { title: "Market Movers" };

export default async function MarketMoversPage() {
  const [strong,cheap]=await Promise.all([readStrongSet(),readCheapStocks()]);
  return <div className="radar-redesign-page radar-movers-reference">
    <MarketsTabs current="/market-movers"/>
    <MarketMovers part="list" strong={strong}/>
    <UpcomingIpos/>
    <CheapStocks file={cheap}/>
  </div>;
}
