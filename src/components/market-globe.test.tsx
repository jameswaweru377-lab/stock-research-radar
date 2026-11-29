import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MarketGlobe } from "./market-globe";

describe("MarketGlobe", () => {
  it("server renders geographic context and a non-WebGL fallback without claiming market state", () => {
    const markup = renderToStaticMarkup(<MarketGlobe />);
    expect(markup).toContain("Global market centres");
    expect(markup).toContain("no live session status");
    expect(markup).toContain("America/New_York");
    expect(markup).toContain("Nairobi");
    expect(markup).toContain("<svg");
    expect(markup).toContain("<canvas");
    expect(markup).toContain("Centre the globe on");
    expect(markup).not.toContain("$");
  });
});
