export const workspaceGroups = [
  { key: "research", title: "Research", primary: "/screener", links: [
    ["/screener", "Stock research"], ["/discover", "SEC company directory"], ["/research-board", "Research board"],
    ["/calendar", "Earnings calendar"], ["/developments", "Latest developments"], ["/history", "Historical data"],
  ] },
  { key: "market", title: "Market", primary: "/market-analysis", links: [
    ["/market-analysis", "US stocks"], ["/market-regime", "Market regime"], ["/market-discovery", "Market discovery"], ["/ranked?view=rising", "Rising steadily"], ["/market-data", "Corporate actions"], ["/data-coverage", "Data coverage"],
  ] },
  { key: "watchlist", title: "Watchlist", primary: "/watchlist", links: [["/watchlist", "Your watchlist"]] },
  { key: "portfolio", title: "Paper portfolio", primary: "/portfolio", links: [["/portfolio", "Paper portfolio"]] },
  { key: "reports", title: "Reports", primary: "/reports", links: [
    ["/reports", "Research reports"], ["/nightly", "Nightly review"], ["/strategy-lab", "Strategy lab"], ["/forward-test", "Live paper test"],
  ] },
  { key: "settings", title: "Workspace settings", primary: "/account", links: [
    ["/account", "Account & sync"], ["/news", "News"], ["/notifications", "Alerts & notifications"], ["/notifications/settings", "Notification settings"], ["/data-coverage", "Data coverage"],
  ] },
] as const;

export function routeMatches(path: string, href: string): boolean {
  return path === href || (href === "/market-analysis" && path.startsWith("/stocks/")) || (href === "/discover" && path.startsWith("/discover/"));
}

export function workspaceForPath(path: string) {
  return workspaceGroups.find(group => group.links.some(([href]) => routeMatches(path, href)));
}
