import { PageCover } from "../../components/page-cover";
import type { Metadata } from "next";
import Link from "next/link";
import { MarketAnalysis } from "../../components/market-analysis";
import { MarketStudioSummary } from "../../components/market-studio-summary";

export const metadata: Metadata = {
  title: "Market regime",
  description: "Measure market proxy regimes and compare locally imported authorized daily OHLCV data.",
};

export default function MarketAnalysisPage() {
  return (
    <div className="d-stack d-tight">
      <PageCover kind="energy" shape="arch" title="Is the market calm or stormy?" lede="Which way the US market is heading, how rough it has been, and the figures behind that."><Link className="d-btn" href="/market-discovery" prefetch={false}>Daily price screen</Link><Link className="d-btn" href="/calendar" prefetch={false}>Calendar</Link><Link className="d-btn" href="/history">Use your own prices</Link></PageCover>
      <MarketStudioSummary />
      <details className="studio-details"><summary>Advanced: analyze your own historical dataset</summary><MarketAnalysis /></details>
    </div>
  );
}
