import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import StrategyLab from "./page";

describe("offline strategy lab", () => {
  it("labels every reported result as a synthetic demo without live execution", () => {
    const markup = renderToStaticMarkup(<StrategyLab />);
    expect(markup).toContain("Synthetic demo only");
    expect(markup).toContain("Live execution disabled");
    expect(markup).toContain("Walk-forward strategy validation");
    expect(markup).toContain("5 years · Daily · Alpaca IEX");
    expect(markup).toContain("1.21%");
    expect(markup).toContain("8.87%");
    expect(markup).toContain("15%");
    expect(markup).toContain("not a guaranteed");
    expect(markup).toContain("DEMO_MARKET");
    expect(markup).toContain("SPY");
    expect(markup).not.toContain("type=\"password\"");
  });
});
