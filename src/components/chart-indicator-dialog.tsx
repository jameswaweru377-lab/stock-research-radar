"use client";

import { useEffect, useRef } from "react";
import { indicatorArt } from "../lib/market/indicator-art";

export type ChartStudy = { id: string; active: boolean; toggle: () => void };

type Section = "box" | "candles" | "patterns" | "strategy";
const sections: { id: Section; title: string; note: string }[] = [
  { id: "box", title: "In their own box", note: "Above and below the candles" },
  { id: "candles", title: "On the candles", note: "The line on your chart has the same colour as its picture" },
  { id: "patterns", title: "Patterns", note: "Drawing only. In our tests they did no better than chance." },
  { id: "strategy", title: "Strategy", note: "Model results" },
];

// colour = the colour of the line or bars on the chart; ink = same colour as text on the card's dark face
export const studyCatalog: Record<string, { name: string; tag: string; note: string; color: string; section: Section }> = {
  steps: { name: "Momentum steps", tag: "MACD 12, 26, 9", note: "Is the push growing or fading?", color: "#2fd07f", section: "box" },
  volume: { name: "Shares traded", tag: "Volume", note: "How many shares changed hands", color: "#5cbcf5", section: "box" },
  rsi: { name: "Heat", tag: "RSI 14", note: "Over 70 is hot, under 30 is cold", color: "#ff8f5a", section: "box" },
  macd: { name: "Two speeds", tag: "MACD", note: "A fast and a slow average", color: "#b59bff", section: "box" },
  vwap: { name: "Average paid", tag: "VWAP", note: "What people paid since the open", color: "#ffbe0b", section: "candles" },
  sma20: { name: "Average of 20", tag: "SMA 20", note: "The middle of the last 20 candles", color: "#5cbcf5", section: "candles" },
  ema20: { name: "Quick average", tag: "EMA 20", note: "Follows new prices faster", color: "#2fd07f", section: "candles" },
  ema50: { name: "Slow average", tag: "EMA 50", note: "Shows the longer direction", color: "#ff8f5a", section: "candles" },
  bollinger: { name: "Usual range", tag: "Bollinger 20, 2", note: "Outside the band is unusual", color: "#4fd6c8", section: "candles" },
  levels: { name: "Key levels", tag: "Levels", note: "Earlier highs, lows and the last close", color: "#ff9ec7", section: "candles" },
  smc: { name: "Structure", tag: "BoS, CHoCH", note: "Breaks of earlier highs and lows", color: "#b59bff", section: "patterns" },
  hunt: { name: "Liquidity hunt", tag: "Sweep and reclaim", note: "A dip under a low that snaps back", color: "#5cbcf5", section: "patterns" },
  patterns: { name: "Candle shapes", tag: "Candlestick patterns", note: "Hammers, dojis and others", color: "#ffbe0b", section: "patterns" },
  htfcisd: { name: "Sweep CISD", tag: "HTF Sweep + CISD", note: "Entry, stop and price targets", color: "#ff9ec7", section: "strategy" },
};

function Picture({ id }: { id: string }) {
  const art = indicatorArt[id];
  if (!art) return null;
  return <svg viewBox={`0 0 ${art.width} 96`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    {art.paths.map(([d, w, dash, opacity], i) => w
      ? <path key={i} d={d} fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} opacity={opacity}/>
      : <path key={i} d={d} fill="currentColor" opacity={opacity}/>)}
  </svg>;
}

export function ChartIndicatorDialog({ studies, onClose, onClear }: {
  studies: ChartStudy[];
  onClose: () => void;
  onClear: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const known = studies.filter(study => studyCatalog[study.id]);
  const count = known.filter(study => study.active).length;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return <dialog ref={dialog} className="radar-study-dialog" aria-labelledby="radar-study-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="radar-study-content">
      <header>
        <div><h2 id="radar-study-title">Indicators</h2><p>Tap a picture to put it on your chart. They describe the past, not the future.</p></div>
        <div className="radar-study-actions">
          {count > 0 && <button type="button" onClick={onClear}>Turn off all {count}</button>}
          <button type="button" className="radar-study-done" autoFocus onClick={onClose}>Done</button>
        </div>
      </header>
      <div className="radar-study-sections">
        {sections.map(section => {
          const items = known.filter(study => studyCatalog[study.id].section === section.id);
          if (!items.length) return null;
          return <section key={section.id} aria-label={section.title}>
            <h3>{section.title} <small>{section.note}</small></h3>
            <div className="radar-study-grid">
              {items.map(study => {
                const meta = studyCatalog[study.id];
                return <button key={study.id} type="button" role="switch" aria-checked={study.active} className="radar-study-card"
                  data-on={study.active || undefined} style={{ "--k": meta.color } as React.CSSProperties} onClick={study.toggle}>
                  <span className="radar-study-picture"><Picture id={study.id}/><i aria-hidden="true">{study.active ? "✓" : "+"}</i></span>
                  <span className="radar-study-name">{meta.name} <small>{meta.tag}</small></span>
                  <span className="radar-study-note">{meta.note}</span>
                </button>;
              })}
            </div>
          </section>;
        })}
      </div>
    </div>
  </dialog>;
}
