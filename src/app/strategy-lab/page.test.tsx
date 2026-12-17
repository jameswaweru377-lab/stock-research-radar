import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import StrategyLab from "./page";

describe("offline strategy lab", () => {
  it("shows only real tests, with no made-up demo results", () => {
    const markup = renderToStaticMarkup(<StrategyLab />);
    expect(markup).toContain("Nothing here sends a real order");
    expect(markup).toContain("Walk-forward strategy validation");
    expect(markup).toContain("5 years · Daily · Alpaca IEX");
    expect(markup).toContain("15 years of history");
    for (const demo of ["Synthetic demo only", "DEMO_MARKET", "1.21%", "8.87%", "Fixture classifications"]) expect(markup).not.toContain(demo);
    expect(markup).not.toContain("type=\"password\"");
  });
});
