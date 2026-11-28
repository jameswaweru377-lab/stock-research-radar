import type { Metadata } from "next";
import Link from "next/link";
import { MarketAnalysis } from "../../components/market-analysis";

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
          <p className="muted max-w-2xl">Measure a dated benchmark&apos;s regime, compare eligible stocks and inspect breadth within your own documented dataset. Research only, no predictions or trading.</p>
        </div>
        <div className="flex flex-wrap gap-2"><Link className="control inline-flex items-center justify-center font-semibold" href="/market-discovery" prefetch={false}>Daily price screen</Link><Link className="control inline-flex items-center justify-center font-semibold" href="/calendar" prefetch={false}>Earnings calendar</Link><Link className="control inline-flex items-center justify-center font-semibold" href="/history">Historical CSV guide</Link></div>
      </header>
      <MarketAnalysis />
    </div>
  );
}
