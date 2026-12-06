import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TerminalMarketTabs } from "./terminal-market-tabs";

it("shows a clear US flag and a distinct Bitcoin logo in the market tabs", () => {
  const markup = renderToStaticMarkup(<TerminalMarketTabs market="crypto"/>);
  expect(markup).toContain('class="terminal-market-flag"');
  expect(markup).toContain('role="img" aria-label="Bitcoin"');
  expect(markup).toContain('class="terminal-bitcoin-mark"');
  expect(markup).toContain('class="sr-only">US Stocks</span>');
  expect(markup).toContain('class="sr-only">Cryptocurrencies</span>');
  expect(markup).not.toContain('>Stocks</span>');
  expect(markup).not.toContain('>Crypto</span>');
  expect(markup).not.toContain(">₿ Cryptocurrencies</a>");
});
