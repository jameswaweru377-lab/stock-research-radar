import type { Metadata } from "next";
import Link from "next/link";
import { MarketEvidence } from "@/components/market-evidence";

export const metadata: Metadata = {
  title: "Market data and evidence",
  description: "Review authorized historical corporate-action evidence and reconcile split-only price changes locally.",
};

export default function MarketDataPage() {
  return (
    <div className="space-y-5">
      <header className="radar-page-heading">
        <div className="space-y-2">
          <p className="eyebrow">Source and adjustment checks</p>
          <h1>Market data &amp; corporate actions</h1>
          <p className="muted max-w-2xl">Document corporate actions before interpreting historical price changes. No live prices or event coverage are assumed.</p>
        </div>
        <Link href="/history" className="control inline-flex items-center font-semibold">Historical research</Link>
      </header>
      <MarketEvidence />
    </div>
  );
}
