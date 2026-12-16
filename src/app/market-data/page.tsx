import { PageCover } from "../../components/page-cover";
import type { Metadata } from "next";
import Link from "next/link";
import { MarketEvidence } from "@/components/market-evidence";

export const metadata: Metadata = {
  title: "Market data and evidence",
  description: "Review authorized historical corporate-action evidence and reconcile split-only price changes locally.",
};

export default function MarketDataPage() {
  return (
    <div className="d-stack d-tight">
      <PageCover kind="make" shape="stair" title="Splits, dividends and other changes" lede="Note what a company did to its shares before you compare old and new prices. Nothing is assumed."><Link className="d-btn" href="/history">Old prices</Link></PageCover>
      <MarketEvidence />
    </div>
  );
}
