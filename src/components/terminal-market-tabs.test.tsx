import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TerminalMarketTabs } from "./terminal-market-tabs";

it("shows the US flag and Bitcoin logo with short visible labels", () => {
  const markup = renderToStaticMarkup(<TerminalMarketTabs market="crypto"/>);
  expect(markup).toContain('class="terminal-market-flag"');
  expect(markup).toContain('role="img" aria-label="Bitcoin"');
  expect(markup).toContain('class="terminal-bitcoin-mark"');
  expect(markup).toContain('class="terminal-market-label">US stocks</span>');
  expect(markup).toContain('class="terminal-market-label">Crypto</span>');
  expect(markup).not.toContain(">₿ Cryptocurrencies</a>");
});
