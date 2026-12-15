export const workspaceGroups = [
  { key: "research", title: "Research", primary: "/screener", links: [
    ["/screener", "Stock research"], ["/discover", "SEC company directory"], ["/research-board", "Research board"],
    ["/calendar", "Earnings calendar"], ["/developments", "Latest developments"], ["/history", "Historical data"],
  ] },
  { key: "market", title: "Market", primary: "/market-analysis", links: [
    ["/market-analysis", "US stocks"], ["/crypto-markets", "Cryptocurrencies"], ["/market-regime", "Market regime"], ["/market-discovery", "Market discovery"], ["/ranked?view=rising", "Rising steadily"], ["/market-data", "Corporate actions"], ["/data-coverage", "Data coverage"],
  ] },
  { key: "watchlist", title: "Watchlist", primary: "/watchlist", links: [["/watchlist", "Your watchlist"]] },
  { key: "portfolio", title: "Paper portfolio", primary: "/portfolio", links: [["/portfolio", "Paper portfolio"]] },
  { key: "investment", title: "My Investment", primary: "/my-investment", links: [["/my-investment", "My Investment"]] },
  { key: "reports", title: "Reports", primary: "/reports", links: [
    ["/reports", "Research reports"], ["/nightly", "Nightly review"], ["/strategy-lab", "Strategy lab"],
  ] },
  { key: "settings", title: "Workspace settings", primary: "/account", links: [
    ["/account", "Account & sync"], ["/notifications", "Alerts & notifications"], ["/notifications/settings", "Notification settings"], ["/data-coverage", "Data coverage"],
  ] },
] as const;

export function routeMatches(path: string, href: string): boolean {
  return path === href || (href === "/market-analysis" && path.startsWith("/stocks/")) || (href === "/discover" && path.startsWith("/discover/")) || (href === "/crypto-markets" && (path.startsWith("/chart/crypto/") || path.startsWith("/crypto/")));
}

export function workspaceForPath(path: string) {
  return workspaceGroups.find(group => group.links.some(([href]) => routeMatches(path, href)));
}
