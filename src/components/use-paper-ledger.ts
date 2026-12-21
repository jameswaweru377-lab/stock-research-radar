"use client";
import {useMemo,useSyncExternalStore} from "react";
import {readPortfolio,portfolioStorageKey} from "@/lib/paper-portfolio";

export const changeEvent = "radar:paper-portfolio";
const serverSnapshot = Symbol("server");
const unavailableSnapshot = Symbol("unavailable");
type StorageSnapshot = string | null | typeof serverSnapshot | typeof unavailableSnapshot;
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(changeEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(changeEvent, listener);
  };
}
function getSnapshot(): StorageSnapshot {
  try { return window.localStorage.getItem(portfolioStorageKey); }
  catch { return unavailableSnapshot; }
}
const getServerSnapshot = (): StorageSnapshot => serverSnapshot;

/** Read-only subscription to the browser-local paper ledger, including storage failures. */
export function usePaperLedger(){
  const raw = useSyncExternalStore<StorageSnapshot>(subscribe, getSnapshot, getServerSnapshot);
  const read = useMemo(() => {
    if (raw === serverSnapshot) return { status: "loading" as const };
    if (raw === unavailableSnapshot) return { status: "unavailable" as const };
    return readPortfolio({ getItem: () => raw, setItem: () => {} });
  }, [raw]);
 return read;
}
