import { expect, it } from "vitest";
import { businessKind } from "./business-color";

it("gives well-known companies their own business color even when the saved sector is broad", () => {
  expect(businessKind("XOM", "Manufacturing")).toBe("energy");
  expect(businessKind("lly", "Manufacturing")).toBe("health");
  expect(businessKind("NVDA")).toBe("tech");
});
it("falls back to the saved sector or industry, then to neutral", () => {
  expect(businessKind("ZZZZ", "Pharmaceutical Products")).toBe("health");
  expect(businessKind("ZZZZ", "Petroleum and Natural Gas")).toBe("energy");
  expect(businessKind("ZZZZ", "Retail trade")).toBe("shop");
  expect(businessKind("ZZZZ", "Financial services")).toBe("money");
  expect(businessKind("ZZZZ", null)).toBe("rest");
});
it("colors crypto pairs as crypto", () => {
  expect(businessKind("BTC/USD")).toBe("coin");
  expect(businessKind("ETH-USD")).toBe("coin");
});
