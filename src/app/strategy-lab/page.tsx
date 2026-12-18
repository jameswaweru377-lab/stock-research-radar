import { PageCover } from "../../components/page-cover";
import type { Metadata } from "next";
import Link from "next/link";
import { BacktestReport } from "../../components/backtest-report";
import { OnlineBacktest } from "../../components/online-backtest";
import { CrossStockWalkForwardPanel } from "../../components/cross-stock-walk-forward-panel";
import { TechnicalValidationSummary } from "../../components/technical-validation";
import { LongHistoryPanel } from "../../components/long-history-panel";
import { AiStrategyPanel } from "../../components/ai-strategy-panel";
import { ScoreValidation } from "../../components/score-validation-panel";
import { PriceReplay } from "../../components/price-replay";

export const metadata: Metadata = { title: "Strategy lab" };

export default function StrategyLab() {
  return (
    <article className="d-stack d-tight">
      <PageCover kind="coin" shape="map" title="Strategy lab" lede="Try an idea on past prices before you believe it. Nothing here sends a real order."><Link className="d-btn" href="/history">Load old prices</Link><Link className="d-btn" href="/forward-test">Live paper test</Link><Link className="d-btn" href="/portfolio">Practice portfolio</Link></PageCover>
      <ScoreValidation />
      <PriceReplay />
      <TechnicalValidationSummary />
      <AiStrategyPanel />
      <LongHistoryPanel />
      <OnlineBacktest />
      <CrossStockWalkForwardPanel />
      <BacktestReport />
    </article>
  );
}
