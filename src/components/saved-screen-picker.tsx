"use client";

import { useState, useSyncExternalStore } from "react";
import { readSavedScreens, writeSavedScreens } from "@/lib/watchlist-storage";
import type { SavedScreen } from "@/lib/watchlist-storage";
import type { ScreenFilters } from "@/lib/screener";

const savedEvent = "radar:screens";
function subscribe(listener: () => void) {
  window.addEventListener(savedEvent, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(savedEvent, listener);
    window.removeEventListener("storage", listener);
  };
}
const getSnapshot = () => JSON.stringify(readSavedScreens());
const getServerSnapshot = () => "[]";

export function SavedScreenPicker({ filters, onLoad }: { filters: ScreenFilters; onLoad: (filters: ScreenFilters) => void }) {
  const screens: SavedScreen[] = JSON.parse(useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot));
  const [name, setName] = useState("");
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("");

  function persist(next: typeof screens, success: string) {
    if (writeSavedScreens(next)) {
      window.dispatchEvent(new Event(savedEvent));
      setMessage(success);
      return true;
    }
    setMessage("Browser storage is unavailable. Your saved screens were not changed.");
    return false;
  }

  return (
    <section className="panel space-y-3 p-4" aria-label="Saved screens">
      <h2 className="font-semibold">Saved screens</h2>
      <form className="flex flex-wrap gap-2" onSubmit={event => {
        event.preventDefault();
        const title = name.trim();
        if (!title) return;
        const others = screens.filter(screen => screen.name !== title);
        if (others.length >= 20) { setMessage("Delete a saved screen before adding another."); return; }
        if (persist([...others, { name: title, filters }], "Screen saved on this browser.")) {
          setName("");
          setSelected(title);
        }
      }}>
        <label className="sr-only" htmlFor="preset-name">Screen name</label>
        <input id="preset-name" className="control min-w-0" placeholder="Name this screen" maxLength={40} value={name} onChange={e => setName(e.target.value)} required />
        <button type="submit" className="action">Save filters</button>
      </form>
      <div className="flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="saved-screen">Saved screen</label>
        <select id="saved-screen" className="control min-w-0 max-w-full" value={selected} onChange={e => setSelected(e.target.value)}>
          <option value="">Choose a saved screen</option>
          {screens.map(screen => <option key={screen.name}>{screen.name}</option>)}
        </select>
        <button className="control disabled:opacity-50" type="button" disabled={!selected} onClick={() => {
          const screen = screens.find(screen => screen.name === selected);
          if (screen) onLoad(screen.filters);
        }}>Apply</button>
        <button className="control disabled:opacity-50" type="button" disabled={!selected} onClick={() => {
          if (persist(screens.filter(screen => screen.name !== selected), "Screen removed.")) setSelected("");
        }}>Delete</button>
      </div>
      <p className="muted text-sm" role="status">{message || "Saved on this browser. Clearing browser data removes saved screens."}</p>
    </section>
  );
}
