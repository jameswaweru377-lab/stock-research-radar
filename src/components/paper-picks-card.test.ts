import { describe, expect, it } from "vitest";
import { livePriceLabel } from "./paper-picks-card";

describe("practice ticket price label", () => {
  it("names the feed the live price came from instead of always saying IEX", () => {
    expect(livePriceLabel("sip+iex")).toBe("Live · IEX, one exchange");
    expect(livePriceLabel("sip")).toBe("All exchanges · 15 min behind");
    expect(livePriceLabel("boats")).toBe("Overnight · 15 min behind");
    expect(livePriceLabel("sip+boats")).toBe("Overnight · 15 min behind");
    expect(livePriceLabel(null)).toBe("Live · IEX, one exchange");
  });
});
