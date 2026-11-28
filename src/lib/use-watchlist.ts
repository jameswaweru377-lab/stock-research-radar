"use client";

import { useSyncExternalStore } from "react";
import { researchSymbols } from "./data/seed";
import { readWatchlist, writeWatchlist } from "./watchlist-storage";

const changeEvent = "radar:watchlist";
const serverSnapshot = JSON.stringify(researchSymbols);
function subscribe(listener: () => void) {
  window.addEventListener(changeEvent, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener("storage", listener);
  };
}
const getSnapshot = () => JSON.stringify(readWatchlist());
const getServerSnapshot = () => serverSnapshot;

export function useWatchlist() {
  const symbols: string[] = JSON.parse(useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot));
  return symbols;
}

export function toggleWatchlist(symbol: string) {
  const current = readWatchlist();
  if (!current.includes(symbol) && current.length >= 200) return "Watchlist limit reached.";
  const next = current.includes(symbol) ? current.filter(item => item !== symbol) : [...current, symbol];
  if (!writeWatchlist(next)) return "Browser storage is unavailable. Your watchlist was not saved.";
  window.dispatchEvent(new Event(changeEvent));
  return "";
}
