import { describe, expect, it } from "vitest";
import {
  boardKey,
  createResearchBoard,
  moveResearchCard,
  updateResearchNote,
  readResearchBoard,
  writeResearchBoard,
} from "./research-board";
import { readWatchlist, writeWatchlist } from "./watchlist-storage";

function memory(initial: [string, string][] = []) {
  const entries = new Map(initial);
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
  };
}

describe("research board", () => {
  it("starts every bundled research profile in the inbox without a personal assessment", () => {
    const board = createResearchBoard();
    expect(board.map(({ symbol }) => symbol)).toEqual(["EXEL", "EPAM", "ANF", "SN", "TGTX", "VNT", "KNSA", "CGON", "CHKP", "BBIO", "SNDK", "NVDA", "MRNA", "AAPL", "MSFT", "AMD", "COST", "WMT", "JPM", "XOM"]);
    expect(board.every(card => card.stage === "inbox" && card.note === "")).toBe(true);
  });

  it("moves only the requested card without changing its note or the source board", () => {
    const original = updateResearchNote(createResearchBoard(), "EXEL", "Review filing");
    const moved = moveResearchCard(original, "EXEL", "investigating");
    expect(moved.find(card => card.symbol === "EXEL")).toEqual({ symbol: "EXEL", stage: "investigating", note: "Review filing" });
    expect(original[0].stage).toBe("inbox");
    expect(moved.slice(1)).toEqual(original.slice(1));
  });

  it("rejects unknown symbols and stage names", () => {
    const board = createResearchBoard();
    expect(moveResearchCard(board, "UNKNOWN", "shortlist")).toEqual(board);
    expect(moveResearchCard(board, "EXEL", "buy")).toEqual(board);
  });

  it("keeps notes as plain bounded text and preserves their stage", () => {
    const board = moveResearchCard(createResearchBoard(), "EXEL", "archived");
    expect(updateResearchNote(board, "EXEL", "<script>\nreview")[0]).toEqual({
      symbol: "EXEL", stage: "archived", note: "<script>\nreview",
    });
    expect(updateResearchNote(board, "EXEL", "a".repeat(2200))[0].note).toHaveLength(2000);
  });

  it("persists stage and note separately from the watchlist", () => {
    const storage = memory();
    expect(writeWatchlist(["ANF"], storage)).toBe(true);
    const board = updateResearchNote(moveResearchCard(createResearchBoard(), "EXEL", "shortlist"), "EXEL", "Review again");
    expect(writeResearchBoard(board, storage)).toBe(true);
    expect(readResearchBoard(storage)).toEqual({ cards: board, status: "ready" });
    expect(readWatchlist(storage)).toEqual(["ANF"]);
  });

  it("normalizes symbols, stages, notes, duplicates and absent seed cards", () => {
    const storage = memory([[boardKey, JSON.stringify({
      version: 1,
      cards: [
        { symbol: " exel ", stage: "shortlist", note: "question" },
        { symbol: "EXEL", stage: "archived", note: "duplicate" },
        { symbol: "EPAM", stage: "buy", note: 7 },
        { symbol: "UNKNOWN", stage: "inbox", note: "no profile" },
        { symbol: "<script>", stage: "inbox", note: "invalid" },
      ],
    })]]);
    const result = readResearchBoard(storage);
    expect(result.status).toBe("ready");
    expect(result.cards).toHaveLength(20);
    expect(result.cards[0]).toEqual({ symbol: "EXEL", stage: "shortlist", note: "question" });
    expect(result.cards[1]).toEqual({ symbol: "EPAM", stage: "inbox", note: "" });
    expect(result.cards[2]).toEqual({ symbol: "ANF", stage: "inbox", note: "" });
  });

  it("does not overwrite unrecognized or corrupt stored versions", () => {
    for (const raw of ["not-json", '{"version":2,"cards":[]}', '{"version":1,"cards":null}']) {
      const storage = memory([[boardKey, raw]]);
      expect(readResearchBoard(storage)).toEqual({ cards: createResearchBoard(), status: "invalid" });
      expect(writeResearchBoard(createResearchBoard(), storage)).toBe(false);
      expect(storage.getItem(boardKey)).toBe(raw);
    }
  });

  it("reports read or write failures without breaking research access", () => {
    const denied = {
      getItem: () => { throw new Error("denied"); },
      setItem: () => { throw new Error("denied"); },
    };
    expect(readResearchBoard(denied)).toEqual({ cards: createResearchBoard(), status: "unavailable" });
    expect(writeResearchBoard(createResearchBoard(), denied)).toBe(false);
    expect(writeResearchBoard(createResearchBoard(), {
      getItem: () => null,
      setItem: () => { throw new Error("quota"); },
    })).toBe(false);
  });

  it("keeps an intentionally empty inbox on reload", () => {
    const storage = memory();
    const board = createResearchBoard().map(card => ({ ...card, stage: "investigating" as const }));
    expect(writeResearchBoard(board, storage)).toBe(true);
    const reloaded = readResearchBoard(storage).cards;
    expect(reloaded.filter(card => card.stage === "inbox")).toEqual([]);
    expect(reloaded.filter(card => card.stage === "investigating")).toHaveLength(20);
  });
});
