import { beforeEach, describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => ({ screen: vi.fn(), symbols: vi.fn() }));
vi.mock("./listing-snapshot.server", () => ({ readListingScreen: reads.screen, readListingSymbols: reads.symbols }));
vi.mock("./market-map", () => ({ marketMapGroups: (rows: unknown[]) => rows.length ? [{ kind: "tech", change: 1, stocks: rows }] : [] }));
vi.mock("../business-color", () => ({ knownBusiness: () => true }));
vi.mock("./sec-fundamentals", () => ({ pricedPerShare: () => true }));
import { readMarketMap, resetMarketMapMemo } from "./market-map.server";

describe("home page market map", () => {
  beforeEach(() => { resetMarketMapMemo(); reads.screen.mockReset(); reads.symbols.mockReset(); });
  it("reads the snapshot once for every load within ten minutes", async () => {
    reads.screen.mockResolvedValue({ table: { rows: [{ symbol: "AAPL", name: "Apple", cik: "1" }] } });
    reads.symbols.mockResolvedValue({ session: "2026-12-16", rows: [{ symbol: "AAPL" }] });
    const first = await readMarketMap(0);
    expect(await readMarketMap(5 * 60_000)).toBe(first);
    expect(reads.screen).toHaveBeenCalledTimes(1);
    await readMarketMap(11 * 60_000);
    expect(reads.screen).toHaveBeenCalledTimes(2);
  });
  it("does not keep an empty read", async () => {
    reads.screen.mockResolvedValue(null);
    expect(await readMarketMap(0)).toBeNull();
    await readMarketMap(1000);
    expect(reads.screen).toHaveBeenCalledTimes(2);
  });
});
