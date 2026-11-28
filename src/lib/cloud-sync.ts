import { normalizeSymbol } from "./data/symbol";
import { noteLimit, researchStages, type ResearchCard } from "./research-board";
import { researchSymbols } from "./data/seed";

export const cloudRowLimit = 200;
export const localWatchlistKey = "radar.watchlist.v1";
export const localBoardKey = "radar.research-board.v1";
export type WorkspaceSnapshot = { symbols: string[]; notes: ResearchCard[] };
export type AccountStatus = { configured: boolean; account: { id: string; email: string } | null };
type StorageReader = Pick<Storage, "getItem">;

const stages = new Set<string>(researchStages.map(stage => stage.id));
const supported = new Set<string>(researchSymbols);
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function validSymbol(value: unknown): value is string {
  return typeof value === "string" && normalizeSymbol(value) === value;
}
function unique<T>(values: T[]) { return new Set(values).size === values.length; }
function validCard(value: unknown): value is ResearchCard {
  return record(value) && Object.keys(value).every(key => ["symbol", "stage", "note"].includes(key)) &&
    validSymbol(value.symbol) && typeof value.stage === "string" && stages.has(value.stage) &&
    typeof value.note === "string" && Array.from(value.note).length <= noteLimit && value.note.length <= noteLimit;
}

export function parseCloudSnapshot(value: unknown): WorkspaceSnapshot {
  if (!record(value) || !Object.keys(value).every(key => ["symbols", "notes"].includes(key)) ||
    !Array.isArray(value.symbols) || !Array.isArray(value.notes) ||
    value.symbols.length > cloudRowLimit || value.notes.length > cloudRowLimit ||
    !value.symbols.every(validSymbol) || !unique(value.symbols) ||
    !value.notes.every(validCard) || !unique(value.notes.map(note => note.symbol))) {
    throw new Error("Workspace data is invalid, duplicated, or exceeds the supported limit.");
  }
  return { symbols: [...value.symbols], notes: value.notes.map(note => ({ ...note })) };
}

function storedJson(storage: StorageReader, key: string): unknown {
  const raw = storage.getItem(key);
  if (raw === null) return undefined;
  if (raw.length > 500_000) throw new Error("Browser data is too large to sync.");
  try { return JSON.parse(raw); }
  catch { throw new Error("Browser data is damaged. Sync has been stopped to preserve it."); }
}

export function readLocalWorkspace(storage: StorageReader): WorkspaceSnapshot {
  // Do not send the default research seed or default cards when no saved local data exists.
  const symbols = storedJson(storage, localWatchlistKey);
  const board = storedJson(storage, localBoardKey);
  if (board !== undefined && (!record(board) || board.version !== 1 || !Array.isArray(board.cards))) {
    throw new Error("Browser research notes use an unsupported format. Sync stopped.");
  }
  const parsed = parseCloudSnapshot({ symbols: symbols === undefined ? [] : symbols, notes: board === undefined ? [] : (board as { cards: unknown[] }).cards });
  if (parsed.notes.some(note => !supported.has(note.symbol))) throw new Error("Browser research notes contain an unsupported symbol. Sync stopped.");
  return { symbols: parsed.symbols, notes: parsed.notes.filter(note => note.stage !== "inbox" || note.note !== "") };
}

export function planWorkspaceImport(destination: WorkspaceSnapshot, source: WorkspaceSnapshot, localDestination = false) {
  const dest = parseCloudSnapshot(destination);
  const incoming = parseCloudSnapshot(source);
  const symbols = [...dest.symbols];
  const symbolSet = new Set(symbols);
  const addedSymbols: string[] = [];
  const addedNotes: ResearchCard[] = [];
  const conflicts: string[] = [];
  const unsupportedNotes: string[] = [];
  const notes = new Map(dest.notes.map(note => [note.symbol, note]));
  for (const symbol of incoming.symbols) {
    if (!symbolSet.has(symbol)) {
      symbols.push(symbol);
      symbolSet.add(symbol);
      addedSymbols.push(symbol);
    }
  }
  for (const note of incoming.notes) {
    if (localDestination && !supported.has(note.symbol)) {
      unsupportedNotes.push(note.symbol);
      continue;
    }
    const existing = notes.get(note.symbol);
    if (existing) {
      if (existing.note !== note.note || existing.stage !== note.stage) conflicts.push(note.symbol);
    } else if (!(localDestination && note.stage === "inbox" && note.note === "")) {
      notes.set(note.symbol, note);
      addedNotes.push(note);
    }
  }
  const combined = parseCloudSnapshot({ symbols, notes: [...notes.values()] });
  return { combined, addedSymbols, addedNotes, conflicts, unsupportedNotes };
}

/** Use the exact browser-local persisted format. No other storage keys are accessed. */
export function applyCloudImport(storage: Pick<Storage, "getItem" | "setItem">, source: WorkspaceSnapshot) {
  const plan = planWorkspaceImport(readLocalWorkspace(storage), source, true);
  let savedSymbols = 0;
  let savedNotes = 0;
  const failed: string[] = [];
  if (plan.addedSymbols.length) {
    try { storage.setItem(localWatchlistKey, JSON.stringify(plan.combined.symbols)); savedSymbols = plan.addedSymbols.length; }
    catch { failed.push("watchlist"); }
  }
  if (plan.addedNotes.length) {
    try {
      const entries = new Map(plan.combined.notes.map(note => [note.symbol, note]));
      const cards = researchSymbols.map(symbol => entries.get(symbol) ?? { symbol, stage: "inbox", note: "" });
      storage.setItem(localBoardKey, JSON.stringify({ version: 1, cards }));
      savedNotes = plan.addedNotes.length;
    } catch { failed.push("research notes"); }
  }
  return { ...plan, savedSymbols, savedNotes, failed };
}
