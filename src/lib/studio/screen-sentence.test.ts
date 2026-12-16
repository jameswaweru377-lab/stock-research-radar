import { describe, expect, it } from "vitest";
import { describeFilter, MAX_FILTERS, parseMarketQuery } from "./market-screener";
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
