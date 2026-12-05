import Link from "next/link";

export function TerminalMarketTabs({ market }: { market: "stocks" | "crypto" }) {
  return <nav className="terminal-market-tabs terminal-tab-strip" aria-label="Market type">
    <Link href="/market-analysis" aria-current={market === "stocks" ? "page" : undefined}>🇺🇸 US Stocks</Link>
    <Link href="/crypto-markets" aria-current={market === "crypto" ? "page" : undefined}>₿ Cryptocurrencies</Link>
  </nav>;
}
