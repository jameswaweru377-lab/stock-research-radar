"use client";
import { useId, useState, useSyncExternalStore } from "react";
import type { MarketMapData } from "../lib/market/market-map";
import { marketSessionOpen } from "../lib/studio/market-session";
import { mapMoves, MAP_REFRESH_MS, type MapSize } from "../lib/market/market-map-reading";
import { useSessionQuoteReading } from "./use-session-quotes";
import { CompanyMap } from "./market-map";
import styles from "./market-map.module.css";

const subscribe = (notify: () => void) => { const timer = window.setInterval(notify, 15_000); return () => window.clearInterval(timer); };
const clock = () => Math.floor(Date.now() / 15_000) * 15_000;

/** Keep the methodology discoverable without a permanent paragraph under the map. */
export function HeatmapInfo({ count, date, mode }: { count: number; date: string; mode: MapSize }) {
  const id = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hovered || focused || pinned;
  const dismiss = () => { setHovered(false); setFocused(false); setPinned(false); };
  return <span className={styles.info} onPointerEnter={event => { if(event.pointerType==="mouse") setHovered(true); }}
    onPointerLeave={() => setHovered(false)}>
    <button type="button" className={styles.infoButton} aria-label="About the market heatmap" aria-expanded={open}
      aria-controls={id} aria-describedby={id}
      onFocus={event => setFocused(event.currentTarget.matches(":focus-visible"))}
      onBlur={() => { setFocused(false); setPinned(false); }}
      onClick={() => setPinned(value => !value)}
      onKeyDown={event => { if(event.key==="Escape") dismiss(); }}>i</button>
    <span id={id} role="tooltip" className={styles.infoPanel} hidden={!open}>
      {count} of the largest known US-listed companies from the {date} snapshot, grouped by business.
      {" "}{mode === "cap" ? "Bigger tiles represent larger saved market values." : "Bigger tiles represent larger absolute moves; flat and unavailable observations get a minimum-size tile."}
      {" "}Green = gain, red = loss, grey = flat or unavailable (—). Group percentages are market-cap-weighted moves of only the displayed stocks with usable prices, not whole-sector index returns; counts show coverage. Header strips and borders occupy a little space. Hover or focus a stock for its source and timestamp. Pick one to open its page.
    </span>
  </span>;
}

export function LiveMarketMap({ data, initialTime }: { data: MarketMapData | null; initialTime: number }) {
  const time = useSyncExternalStore(subscribe, clock, () => initialTime);
  const regular = marketSessionOpen(new Date(time));
  const symbols = data?.groups.flatMap(group => group.stocks.map(stock => stock.symbol)) ?? [];
  const reading = useSessionQuoteReading(regular ? symbols : [], MAP_REFRESH_MS);
  const [mode, setMode] = useState<MapSize>("cap");
  const now = new Date(Math.max(time, reading.checkedAt));
  const moves = mapMoves(data, reading.quotes, now);
  const known = Object.values(moves).filter(move => move.change !== null).length;
  const date = data?.session;
  return <section aria-label="US market performance heatmap" className="d-col">
    <div className={styles.top}>
      <div><div className={styles.heading}><h2 className="d-h2">Market heatmap</h2>{date && <HeatmapInfo count={symbols.length} date={date} mode={mode}/>}</div>
        <p className="d-note" role="status">{regular
          ? `Regular session · ${known}/${symbols.length} with current-session moves · IEX or delayed SIP (15 min) · checked each minute while visible.`
          : date ? `Completed-session snapshot · ${date} · ${known}/${symbols.length} with reported moves.` : "Market map unavailable."}</p></div>
      <div className={styles.modes} role="group" aria-label="Heatmap tile size">
        <button type="button" aria-pressed={mode === "cap"} onClick={() => setMode("cap")}>Company size</button>
        <button type="button" aria-pressed={mode === "move"} onClick={() => setMode("move")}>Daily move</button>
      </div>
    </div>
    <CompanyMap data={data} moves={moves} mode={mode}/>
  </section>;
}
