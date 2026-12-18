import type { Metadata } from "next";
import { MarketsTabs } from "@/components/markets-tabs";
import { MarketMovers } from "@/components/market-movers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata: Metadata = { title: "Market Movers" };

export default function MarketMoversPage() {
  return <div className="radar-redesign-page radar-movers-reference">
    <MarketsTabs current="/market-movers"/>
    <MarketMovers part="list"/>
  </div>;
}
