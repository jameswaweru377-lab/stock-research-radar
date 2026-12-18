import type { Metadata } from "next";
import { MarketsTabs } from "@/components/markets-tabs";
import { MarketMovers } from "@/components/market-movers";
import { readStrongSet } from "@/lib/market/listing-snapshot.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata: Metadata = { title: "Market Movers" };

export default async function MarketMoversPage() {
  const strong=await readStrongSet();
  return <div className="radar-redesign-page radar-movers-reference">
    <MarketsTabs current="/market-movers"/>
    <MarketMovers part="list" strong={strong}/>
  </div>;
}
