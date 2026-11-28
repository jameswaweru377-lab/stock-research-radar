import { describe, expect, it } from "vitest";
import { getStockProvider } from "./provider";
import { percent, usd } from "./format";
import { adjustedReturn, markStale, convertUsd } from "./quality";
import { screenStocks } from "../screener";
import { readWatchlist, writeWatchlist, readSavedScreens, writeSavedScreens } from "../watchlist-storage";

describe("research data", () => {
  it("labels eleven profiles demo and leaves returns unavailable", async () => {
    const provider = getStockProvider();
    const result = await provider.listStocks();
    expect(result.status).toBe("demo");
    expect(result.data).toHaveLength(11);
    expect((await provider.getStock(" exel ")).data?.return1y.data).toBeNull();
    expect((await provider.getStock("exel")).data?.return1y.status).toBe("unavailable");
  });

  it("rejects unknown and malformed ticker routes", async () => {
    for (const symbol of ["ZZVZZ", "EXEL' OR 1=1", "<img src=x>"]) {
      expect((await getStockProvider().getStock(symbol)).status).toBe("unavailable");
    }
  });

  it("preserves missing values, distinguishing them from zero", () => {
    expect(percent(null)).toBe("Unavailable");
    expect(percent(0)).toBe("0.00%");
    expect(usd(NaN)).toBe("Unavailable");
  });

  it("uses comparable split-adjusted closes and rejects missing basis", () => {
    expect(adjustedReturn(50, 55, "split-adjusted")).toBeCloseTo(10);
    expect(adjustedReturn(100, 55, null)).toBeNull();
    expect(adjustedReturn(null, 55, "split-adjusted")).toBeNull();
  });

  it("marks a dated verified value stale without promoting other states", () => {
    const result = { status: "ok" as const, data: 10, source: "fixture", asOf: "2026-01-01T00:00:00Z", retrievedAt: null, adjustmentMethod: null };
    expect(markStale(result, Date.parse("2026-01-03"), 86400000).status).toBe("stale");
    expect(markStale({ ...result, status: "demo" }, Date.parse("2026-01-03"), 86400000).status).toBe("demo");
    expect(convertUsd(12, null)).toBeNull();
  });

  it("filters by sector, accepts case-insensitive queries and treats markup as text", async () => {
    const { data } = await getStockProvider().listStocks();
    expect(screenStocks(data!, { query: " ePaM " }).map(row => row.symbol)).toEqual(["EPAM"]);
    expect(screenStocks(data!, { sector: "Healthcare" }).every(row => row.sector === "Healthcare")).toBe(true);
    expect(screenStocks(data!, { query: "<img src=x>" })).toEqual([]);
  });

  it("sorts known returns before missing returns in both directions", async () => {
    const { data } = await getStockProvider().listStocks();
    const [a, b, c] = data!;
    const rows = [a, { ...b, return1y: { ...b.return1y, data: -10 } }, { ...c, return1y: { ...c.return1y, data: 0 } }];
    expect(screenStocks(rows, { sortKey: "return1y", direction: "asc" }).map(row => row.symbol)).toEqual([b.symbol, c.symbol, a.symbol]);
    expect(screenStocks(rows, { sortKey: "return1y", direction: "desc" }).map(row => row.symbol)).toEqual([c.symbol, b.symbol, a.symbol]);
  });
});

describe("browser persistence", () => {
  function memory() {
    const entries = new Map<string, string>();
    return { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => { entries.set(key, value); } };
  }

  it("seeds once, normalizes duplicates, and preserves a deliberately empty list", () => {
    const storage = memory();
    expect(readWatchlist(storage)).toHaveLength(11);
    expect(writeWatchlist([" exel ", "EXEL"], storage)).toBe(true);
    expect(readWatchlist(storage)).toEqual(["EXEL"]);
    writeWatchlist([], storage);
    expect(readWatchlist(storage)).toEqual([]);
  });

  it("survives bad JSON and denied browser storage", () => {
    const denied = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
    expect(readWatchlist({ ...denied, getItem: () => "oops" })).toHaveLength(11);
    expect(readWatchlist(denied)).toHaveLength(11);
    expect(writeWatchlist(["EXEL"], denied)).toBe(false);
    expect(readSavedScreens(denied)).toEqual([]);
  });

  it("persists validated filter presets", () => {
    const storage = memory();
    const presets = [{ name: "Tech", filters: { sector: "Technology", sortKey: "symbol" as const } }];
    expect(writeSavedScreens(presets, storage)).toBe(true);
    expect(readSavedScreens(storage)).toMatchObject(presets);
  });
});
