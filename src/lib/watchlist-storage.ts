import { normalizeSymbol } from "./data/symbol";
import { researchSymbols } from "./data/seed";
import { sortKeys, type ScreenFilters } from "./screener";

type StorageLike = Pick<Storage, "getItem" | "setItem">;
export type SavedScreen = { name: string; filters: ScreenFilters };

const watchlistKey = "radar.watchlist.v1";
const screenKey = "radar.screens.v1";

function read(key: string, storage?: StorageLike): unknown {
  try {
    const raw = (storage ?? window.localStorage).getItem(key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch { return undefined; }
}

function write(key: string, value: unknown, storage?: StorageLike) {
  try {
    (storage ?? window.localStorage).setItem(key, JSON.stringify(value));
    return true;
  } catch { return false; }
}

function cleanSymbols(values: unknown[]) {
  const unique = new Set<string>();
  for (const value of values.slice(0, 200)) {
    const symbol = typeof value === "string" ? normalizeSymbol(value) : null;
    if (symbol) unique.add(symbol);
  }
  return [...unique];
}

export function readWatchlist(storage?: StorageLike): string[] {
  const value = read(watchlistKey, storage);
  return Array.isArray(value) ? cleanSymbols(value) : [...researchSymbols];
}

export function writeWatchlist(symbols: string[], storage?: StorageLike) {
  return write(watchlistKey, cleanSymbols(symbols), storage);
}

function cleanScreens(values: unknown[]): SavedScreen[] {
  return values.slice(0, 20).flatMap(value => {
    if (!value || typeof value !== "object" || !("name" in value) || typeof value.name !== "string" || !value.name.trim()) return [];
    if (!("filters" in value) || !value.filters || typeof value.filters !== "object") return [];
    const raw = value.filters as Record<string, unknown>;
    return [{
      name: value.name.trim().slice(0, 40),
      filters: {
        query: typeof raw.query === "string" ? raw.query.slice(0, 80) : "",
        sector: typeof raw.sector === "string" ? raw.sector.slice(0, 80) : "",
        sortKey: sortKeys.find(key => key === raw.sortKey) ?? "symbol",
        direction: raw.direction === "desc" ? "desc" : "asc",
      },
    }];
  });
}

export function readSavedScreens(storage?: StorageLike): SavedScreen[] {
  const value = read(screenKey, storage);
  return Array.isArray(value) ? cleanScreens(value) : [];
}

export function writeSavedScreens(screens: SavedScreen[], storage?: StorageLike) {
  return write(screenKey, cleanScreens(screens), storage);
}
