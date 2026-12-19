import { describe, expect, it } from "vitest";
import { fetchSplitHistory, normalizeSplitHistory, reverseSplitWarning, splitLabel } from "./split-history";

const now = new Date("2026-12-19T12:00:00Z");
const nvidia = { next_page_token: null, corporate_actions: { forward_splits: [
  { id: "a", symbol: "NVDA", new_rate: 4, old_rate: 1, process_date: "2021-07-20", ex_date: "2021-07-20" },
  { id: "b", symbol: "NVDA", new_rate: 10, old_rate: 1, process_date: "2024-06-10", ex_date: "2024-06-10" },
] } };
const reverseSplitter = { next_page_token: null, corporate_actions: { reverse_splits: [
  { id: "r1", symbol: "MULN", new_symbol: "MULN", new_rate: 1, old_rate: 25, ex_date: "2023-05-04" },
  { id: "r2", symbol: "MULN", new_symbol: "MULN", new_rate: 1, old_rate: 9, ex_date: "2023-08-11" },
  { id: "r3", symbol: "MULN", new_symbol: "MULN", new_rate: 1, old_rate: 100, ex_date: "2023-12-21" },
  { id: "r4", symbol: "MULN", new_symbol: "MULN", new_rate: 1, old_rate: 30, ex_date: "2024-05-02" },
] } };

describe("split history", () => {
  it("labels normal and reverse splits in plain words", () => {
    expect(splitLabel("forward", 10, 1)).toBe("10-for-1 split");
    expect(splitLabel("forward", 3, 2)).toBe("3-for-2 split");
    expect(splitLabel("reverse", 1, 100)).toBe("1-for-100 reverse split");
  });
  it("keeps the splits oldest first with their ex-dates", () => {
    const h = normalizeSplitHistory(nvidia, "NVDA", now);
    expect(h.status).toBe("ok");
    expect(h.splits.map(s => s.date + " " + s.label)).toEqual(["2021-07-20 4-for-1 split", "2024-06-10 10-for-1 split"]);
  });
  it("drops other symbols, wrong-way ratios and duplicates, and flags the gaps", () => {
    const h = normalizeSplitHistory({ next_page_token: null, corporate_actions: { forward_splits: [
      ...nvidia.corporate_actions.forward_splits, nvidia.corporate_actions.forward_splits[1],
      { id: "c", symbol: "AAPL", new_rate: 4, old_rate: 1, ex_date: "2020-08-31" },
      { id: "d", symbol: "NVDA", new_rate: 1, old_rate: 2, ex_date: "2019-01-02" },
    ] } }, "NVDA", now);
    expect(h.splits).toHaveLength(2);
    expect(h.status).toBe("partial");
  });
  it("marks a second page as possibly incomplete and rejects unreadable answers", () => {
    expect(normalizeSplitHistory({ ...nvidia, next_page_token: "more" }, "NVDA", now).status).toBe("partial");
    expect(normalizeSplitHistory({ bars: [] }, "NVDA", now).status).toBe("unavailable");
  });
  it("warns about repeated recent reverse splits, not about normal splits", () => {
    const warning = reverseSplitWarning(normalizeSplitHistory(reverseSplitter, "MULN", now).splits, now);
    expect(warning?.label).toBe("4 reverse splits since 2023");
    expect(warning?.detail).toContain("lost most of their money");
    expect(reverseSplitWarning(normalizeSplitHistory(nvidia, "NVDA", now).splits, now)).toBeNull();
    const one = reverseSplitWarning([{ date: "2025-02-03", kind: "reverse", newRate: 1, oldRate: 10, label: "1-for-10 reverse split" }], now);
    expect(one?.label).toBe("1 reverse split since 2025");
    expect(reverseSplitWarning([{ date: "2015-02-03", kind: "reverse", newRate: 1, oldRate: 10, label: "1-for-10 reverse split" }], now)).toBeNull();
  });
  it("asks the provider for split records only, with the market data key", async () => {
    let asked = "";
    const fetcher = (async (input: RequestInfo | URL) => { asked = String(input); return new Response(JSON.stringify(nvidia), { status: 200, headers: { "content-type": "application/json" } }); }) as typeof fetch;
    const h = await fetchSplitHistory("NVDA", now, { ALPACA_API_KEY: "k", ALPACA_API_SECRET: "s" }, fetcher);
    expect(asked).toContain("types=forward_split%2Creverse_split");
    expect(asked).toContain("symbols=NVDA");
    expect(h.splits).toHaveLength(2);
    expect((await fetchSplitHistory("NVDA", now, {}, fetcher)).status).toBe("unavailable");
  });
});
