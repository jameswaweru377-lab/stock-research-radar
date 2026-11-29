import type { Metadata } from "next";
import Link from "next/link";
import { MarketAnalysis } from "../../components/market-analysis";
import { MarketStudioSummary } from "../../components/market-studio-summary";

export const metadata: Metadata = {
  title: "Market analysis",
  description: "Measure market proxy regimes and compare locally imported authorized daily OHLCV data.",
};

export default function MarketAnalysisPage() {
  return (
    <div className="space-y-5">
      <header className="radar-page-heading">
        <div className="space-y-2">
          <p className="eyebrow">Quantitative research</p>
          <h1>Market analysis</h1>
          <p className="muted max-w-2xl">Understand the direction of the US market, review the evidence behind it, and explore advanced analysis when needed.</p>
        </div>
        <div className="flex flex-wrap gap-2"><Link className="control inline-flex items-center justify-center font-semibold" href="/market-discovery" prefetch={false}>Daily price screen</Link><Link className="control inline-flex items-center justify-center font-semibold" href="/calendar" prefetch={false}>Earnings calendar</Link><Link className="control inline-flex items-center justify-center font-semibold" href="/history">Historical CSV guide</Link></div>
      </header>
      <MarketStudioSummary />
      <details className="studio-details"><summary>Advanced: analyze your own historical dataset</summary><MarketAnalysis /></details>
    </div>
  );
}
