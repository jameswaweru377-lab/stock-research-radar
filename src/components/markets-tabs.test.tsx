import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MarketsTabs } from "./markets-tabs";
it("marks only the current tab", () => {
  const html = renderToStaticMarkup(<MarketsTabs current="/market-movers"/>);
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).toMatch(/aria-current="page"[^>]*>Top movers|href="\/market-movers"[^>]*aria-current="page"/);
});
