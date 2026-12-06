import Link from "next/link";
import type { ReactNode } from "react";

export function TerminalMarketTabs({ market, actions }: { market: "stocks" | "crypto"; actions?: ReactNode }) {
  return <div className="terminal-market-toolbar">
    <nav className="terminal-market-tabs terminal-compact-tabs" aria-label="Market type">
      <Link href="/market-analysis" aria-current={market === "stocks" ? "page" : undefined}>
        <span className="terminal-market-flag" role="img" aria-label="US flag">🇺🇸</span>
        <span className="terminal-market-tab-label">Stocks</span>
        <span className="sr-only">US Stocks</span>
      </Link>
      <Link href="/crypto-markets" aria-label="Cryptocurrencies" title="Cryptocurrencies" aria-current={market === "crypto" ? "page" : undefined}>
        <span className="terminal-bitcoin-mark" role="img" aria-label="Bitcoin">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="12" cy="12" r="11" fill="#F7931A"/>
            <path d="M16.95 10.05c.22-1.47-.9-2.27-2.43-2.8l.5-2.02-1.23-.3-.48 1.97c-.32-.08-.65-.16-.97-.23l.48-1.97-1.23-.3-.5 2.02c-.27-.06-.52-.12-.78-.18v-.01l-1.7-.42-.33 1.3s.9.21.88.23c.5.12.59.44.57.7l-.57 2.27.13.04-.13-.03-.8 3.2c-.06.16-.23.4-.6.3.01.02-.88-.22-.88-.22l-.6 1.39 1.6.4c.3.08.6.16.9.23l-.5 2.04 1.23.3.5-2.02c.33.09.65.17.96.25l-.5 2.02 1.23.3.5-2.03c2.08.39 3.65.24 4.3-1.65.53-1.52-.03-2.4-1.11-2.97.8-.18 1.39-.68 1.55-1.72Zm-2.8 3.92c-.37 1.52-2.91.7-3.73.5l.67-2.68c.82.2 3.46.6 3.06 2.18Zm.37-3.94c-.34 1.37-2.46.68-3.14.52l.6-2.43c.68.17 2.89.5 2.54 1.91Z" fill="#fff"/>
          </svg>
        </span>
        <span className="terminal-market-tab-label">Crypto</span>
        <span className="sr-only">Cryptocurrencies</span>
      </Link>
    </nav>
    {actions && <nav className="terminal-market-actions terminal-compact-tabs" aria-label="Stock session data">{actions}</nav>}
  </div>;
}
