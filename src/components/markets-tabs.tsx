import Link from "next/link";

const tabs = [["/market-analysis", "Stocks"], ["/market-movers", "Top movers"], ["/screener", "Screener"]] as const;
/** Three look-alike tabs: each is its own page, so every one loads as fast as before. */
export function MarketsTabs({ current }: { current: (typeof tabs)[number][0] }) {
  return <nav className="d-tabs" aria-label="Markets sections">{tabs.map(([href, label]) => <Link key={href} prefetch={false} href={href} aria-current={href === current ? "page" : undefined}>{label}</Link>)}</nav>;
}
