import { researchSymbols } from "./data/seed";
import { normalizeSymbol } from "./data/symbol";

export const researchStages = [
  { id: "inbox", label: "Inbox", description: "Research to organize" },
  { id: "investigating", label: "Investigating", description: "Questions and sources to explore" },
  { id: "shortlist", label: "Shortlist", description: "Names to revisit for research" },
  { id: "archived", label: "Archived", description: "Research set aside" },
] as const;

export type ResearchStage = (typeof researchStages)[number]["id"];
export type ResearchCard = { symbol: string; stage: ResearchStage; note: string };
type StorageLike = Pick<Storage, "getItem" | "setItem">;
type ReadResult = { cards: ResearchCard[]; status: "ready" | "invalid" | "unavailable" };

export const boardKey = "radar.research-board.v1";
export const noteLimit = 2_000;
const version = 1;
const known = new Set<string>(researchSymbols);

function isStage(value: unknown): value is ResearchStage {
  return researchStages.some(stage => stage.id === value);
}

function cleanNote(value: unknown): string {
  return typeof value === "string" ? value.slice(0, noteLimit) : "";
}

export function createResearchBoard(): ResearchCard[] {
  return researchSymbols.map(symbol => ({ symbol, stage: "inbox", note: "" }));
}

function normalizeCards(values: unknown[]): ResearchCard[] {
  const valid = new Map<string, ResearchCard>();
  for (const value of values.slice(0, 200)) {
    if (!value || typeof value !== "object") continue;
    const raw = value as Record<string, unknown>;
    const symbol = typeof raw.symbol === "string" ? normalizeSymbol(raw.symbol) : null;
    if (!symbol || !known.has(symbol) || valid.has(symbol)) continue;
    valid.set(symbol, { symbol, stage: isStage(raw.stage) ? raw.stage : "inbox", note: cleanNote(raw.note) });
  }
  return createResearchBoard().map(card => valid.get(card.symbol) ?? card);
}

export function moveResearchCard(cards: ResearchCard[], symbol: string, stage: string): ResearchCard[] {
  if (!known.has(symbol) || !isStage(stage)) return cards;
  if (cards.find(card => card.symbol === symbol)?.stage === stage) return cards;
  return cards.map(card => card.symbol === symbol ? { ...card, stage } : card);
}

export function updateResearchNote(cards: ResearchCard[], symbol: string, note: string): ResearchCard[] {
  if (!known.has(symbol)) return cards;
  const clean = cleanNote(note);
  if (cards.find(card => card.symbol === symbol)?.note === clean) return cards;
  return cards.map(card => card.symbol === symbol ? { ...card, note: clean } : card);
}

export function readResearchBoard(storage?: StorageLike): ReadResult {
  let raw: string | null;
  try {
    raw = (storage ?? window.localStorage).getItem(boardKey);
  } catch {
    return { cards: createResearchBoard(), status: "unavailable" };
  }
  if (raw === null) return { cards: createResearchBoard(), status: "ready" };
  try {
    // Bound parsing work and decline to overwrite a newer or unrecognized format.
    if (raw.length > 200_000) throw new Error("Board too large");
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== "object" || !("version" in saved) || saved.version !== version ||
        !("cards" in saved) || !Array.isArray(saved.cards)) {
      throw new Error("Unrecognized board format");
    }
    return { cards: normalizeCards(saved.cards), status: "ready" };
  } catch {
    return { cards: createResearchBoard(), status: "invalid" };
  }
}

export function writeResearchBoard(cards: ResearchCard[], storage?: StorageLike): boolean {
  try {
    const target = storage ?? window.localStorage;
    if (readResearchBoard(target).status !== "ready") return false;
    target.setItem(boardKey, JSON.stringify({ version, cards: normalizeCards(cards) }));
    return true;
  } catch {
    return false;
  }
}
