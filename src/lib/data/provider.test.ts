import { afterEach, describe, expect, it } from "vitest";
import { getStockProvider } from "./provider";
import { demoProvider } from "./demo-provider";
import { secProvider } from "./sec-provider";

afterEach(() => {
  delete process.env.SEC_USER_AGENT;
});

describe("getStockProvider", () => {
  it("falls back to the labeled demo provider with no SEC contact configured", () => {
    delete process.env.SEC_USER_AGENT;
    expect(getStockProvider()).toBe(demoProvider);
  });

  it("rejects a placeholder SEC contact the same way the SEC client would", () => {
    process.env.SEC_USER_AGENT = "Stock Research Radar/1.0 your-email@example.com";
    expect(getStockProvider()).toBe(demoProvider);
  });

  it("uses the real SEC-backed universe once a monitored contact is configured", () => {
    process.env.SEC_USER_AGENT = "Stock Research Radar/1.0 radar@research-lab.edu";
    expect(getStockProvider()).toBe(secProvider);
  });

  it("still allows an explicit provider override", () => {
    process.env.SEC_USER_AGENT = "Stock Research Radar/1.0 radar@research-lab.edu";
    expect(getStockProvider(demoProvider)).toBe(demoProvider);
  });
});
