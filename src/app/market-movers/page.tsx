import type { Metadata } from "next";
import { MarketMovers } from "@/components/market-movers";
import { PagePurpose, purposes } from "@/components/page-purpose";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata: Metadata = { title: "Market Movers" };

export default function MarketMoversPage() {
  return <div className="radar-redesign-page space-y-3">
    <PagePurpose purpose={purposes.movers}/>
    <MarketMovers/>
  </div>;
}
