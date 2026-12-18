import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { IndexStrip } from "./index-strip";
const row = (symbol: string, change: number | null) => ({ symbol, name: symbol, exchange: "A", session: change === null ? undefined : { date: "d", close: 1, change, volume: 1, relativeVolume: null } }) as never;
it("shows only funds with a saved change and hides the strip when none", () => {
  const html = renderToStaticMarkup(<IndexStrip rows={[row("SPY", 1.234), row("QQQ", -0.5), row("DIA", null)]}/>);
  expect(html).toContain("+1.23%"); expect(html).toContain("−0.50%"); expect(html).not.toContain("Dow");
  expect(renderToStaticMarkup(<IndexStrip rows={[row("SPY", null)]}/>)).toBe("");
});
