import { describe, expect, it } from "vitest";
import { describeFilter, MAX_FILTERS, parseMarketQuery, screenMarket, type ScreenRow } from "./market-screener";
import { fullTableHref, readOrder, readSentence, sentenceFilters, slots } from "./screen-sentence";

describe("screener sentence", () => {
  it("starts from the first words and ignores unknown ones", () => {
    expect(readSentence({ size: "huge" })).toEqual(readSentence({}));
    expect(sentenceFilters(readSentence({})).map(describeFilter)).toEqual(["Market cap (est.) ≥ 10000 USD millions", "Net margin ≥ 0.01%", "Revenue growth ≥ 10%", "1 month ≥ 0.01%"]);
  });
  it("never drops a rule: the longest sentence fits the filter limit", () => {
    const most = slots.reduce((sum, slot) => sum + Math.max(...slot.choices.map(choice => choice.rules ? choice.rules.split(",").length : 0)), 0);
    expect(most).toBeLessThanOrEqual(MAX_FILTERS);
    expect(sentenceFilters(readSentence({ size: "medium", profit: "very", growth: "25", debt: "little", trend: "down" }))).toHaveLength(6);
  });
  it("opens the same rules and order on the full table", () => {
    const sentence = readSentence({ size: "small", debt: "little" });
    const query = parseMarketQuery(Object.fromEntries(new URL("https://x" + fullTableHref(sentence, "growing")).searchParams));
    expect(query.filters).toEqual(sentenceFilters(sentence));
    expect(query.sort).toBe("salesGrowth");
    expect(readOrder("nothing")).toBe("largest");
  });
});

describe("rolling price direction", () => {
  const periods = [["up-day", "down-day", "change"], ["up-five", "down-five", "fiveDay"],
    ["up-fortnight", "down-fortnight", "fortnight"], ["up", "down", "month"],
    ["up-half", "down-half", "halfYear"], ["up-year", "down-year", "yearReturn"],
    ["up-two", "down-two", "twoYear"]] as const;
  it.each(periods)("filters all results using %s and %s on %s (not another period)", (up, down, key) => {
    const make = (symbol: string, n: number | null): ScreenRow => ({
      symbol, name: symbol, exchange: "Nasdaq", cik: "", status: "ok", latestClose: 100,
      retrievedAt: "2026-12-22T22:00:00Z", returnPercent: key === "change" ? n : 80,
      relativePercentPoints: null, reason: null,
      metrics: {volume: 1, estimatedDollarVolume: 100, weekReturn: 80, monthReturn: key === "month" ? n : 80, relativeVolume: null, rsi: null, atrPercent: null, high20: null, low20: null, beta20: null},
      trendReturns: {fiveDay: key === "fiveDay" ? n : 80, fortnight: key === "fortnight" ? n : 80, halfYear: key === "halfYear" ? n : 80, yearReturn: key === "yearReturn" ? n : 80, twoYear: key === "twoYear" ? n : 80},
    } as ScreenRow);
    const rows = [make("UP", 20), make("DOWN", -20), make("FLAT", 0), make("MISSING", null), ...Array.from({length: 55}, (_, i) => make("EX"+i, -2))];
    const query = (trend: string) => parseMarketQuery(Object.fromEntries(new URL("https://x" + fullTableHref(readSentence({size:"any",profit:"any",growth:"any",debt:"any",trend}),"largest")).searchParams));
    expect(query(up).filters).toEqual([{key,op:"min",value:0.01}]);
    expect(query(down).filters).toEqual([{key,op:"max",value:-0.01}]);
    expect(screenMarket(rows,query(up)).rows.map(r=>r.symbol)).toEqual(["UP"]);
    expect(screenMarket(rows,query(down)).total).toBe(56);
    expect(screenMarket(rows,query("any")).total).toBe(59);
  });
});
