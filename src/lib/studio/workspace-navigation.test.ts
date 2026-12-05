import { describe, expect, it } from "vitest";
import { routeMatches, workspaceForPath } from "./workspace-navigation";
describe("research studio workspace navigation", () => {
  it("leaves the existing overview outside the workspace frame", () => {
    expect(workspaceForPath("/")).toBeUndefined();
  });
  it.each([
    ["/screener", "research"], ["/stocks/ANF", "research"], ["/discover/ANF", "research"],
    ["/calendar", "research"], ["/developments", "research"], ["/research-board", "research"],
    ["/history", "research"], ["/market-analysis", "market"], ["/crypto-markets", "market"], ["/chart/crypto/BTC-USD", "market"], ["/market-discovery", "market"],
    ["/market-data", "market"], ["/data-coverage", "market"], ["/watchlist", "watchlist"],
    ["/portfolio", "portfolio"], ["/reports", "reports"], ["/nightly", "reports"],
    ["/strategy-lab", "reports"], ["/notifications", "settings"], ["/account", "settings"],
  ])("groups %s within %s", (path, group) => {
    expect(workspaceForPath(path)?.key).toBe(group);
  });
  it("shows Cryptocurrencies next to US stocks inside the Markets tab",()=>{
    const group=workspaceForPath("/market-analysis");
    expect(group?.links).toContainEqual(["/market-analysis","US stocks"]);
    expect(group?.links).toContainEqual(["/crypto-markets","Cryptocurrencies"]);
  });
  it("does not treat different prefix names as the current tab", () => {
    expect(routeMatches("/market-data-extra", "/market-data")).toBe(false);
    expect(routeMatches("/chart/crypto/ETH-USD", "/crypto-markets")).toBe(true);
    expect(routeMatches("/chart/crypto-extra/ETH-USD", "/crypto-markets")).toBe(false);
  });
});
