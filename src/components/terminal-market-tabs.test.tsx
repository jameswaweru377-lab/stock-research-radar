import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TerminalMarketTabs } from "./terminal-market-tabs";

it("shows a clear US flag and a distinct Bitcoin logo in the market tabs", () => {
  const markup = renderToStaticMarkup(<TerminalMarketTabs market="crypto"/>);
  expect(markup).toContain('class="terminal-market-flag"');
  expect(markup).toContain('role="img" aria-label="Bitcoin"');
  expect(markup).toContain('class="terminal-bitcoin-mark"');
  expect(markup).toContain("US Stocks");
  expect(markup).toContain("Cryptocurrencies");
  expect(markup).not.toContain(">₿ Cryptocurrencies</a>");
});
