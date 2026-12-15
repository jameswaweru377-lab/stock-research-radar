import type { Metadata } from "next";
import { MarketMovers } from "@/components/market-movers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata: Metadata = { title: "Market Movers" };

export default function MarketMoversPage() {
  return <div className="radar-redesign-page radar-movers-reference">
    <MarketMovers/>
  </div>;
}
