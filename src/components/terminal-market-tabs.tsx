import Link from "next/link";
import type { ReactNode } from "react";

export function TerminalMarketTabs({ market, actions }: { market: "stocks" | "crypto"; actions?: ReactNode }) {
  return <div className="terminal-market-toolbar">
    <nav className="terminal-market-tabs terminal-compact-tabs" aria-label="Market type">
    <Link href="/market-analysis" aria-current={market === "stocks" ? "page" : undefined}>🇺🇸 US Stocks</Link>
    <Link href="/crypto-markets" aria-current={market === "crypto" ? "page" : undefined}>₿ Cryptocurrencies</Link>
    </nav>
    {actions && <nav className="terminal-market-actions terminal-compact-tabs" aria-label="Stock session data">{actions}</nav>}
  </div>;
}
