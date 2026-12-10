"use client";

import { useEffect, useRef, useState } from "react";

export type ChartStudy = {
  name: string;
  category: string;
  active: boolean;
  color?: string;
  description?: string;
  toggle: () => void;
};

export function ChartIndicatorDialog({ studies, onClose, onClear }: {
  studies: ChartStudy[];
  onClose: () => void;
  onClear: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const categories = ["All", ...new Set(studies.map(study => study.category))];
  const query = search.trim().toLowerCase();
  const filtered = studies.filter(study =>
    (category === "All" || study.category === category) &&
    study.name.toLowerCase().includes(query)
  );

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return <dialog ref={dialog} className="radar-study-dialog" aria-labelledby="radar-study-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="radar-study-content">
      <header><h2 id="radar-study-title">Chart indicators</h2><button aria-label="Close indicators" onClick={onClose}>×</button></header>
      <input type="search" aria-label="Search indicators" placeholder="Search indicators" value={search}
        onChange={event => { setSearch(event.target.value); setCategory("All"); }}/>
      <div className="radar-study-browser">
        <nav aria-label="Indicator categories">
          {categories.map(label => <button key={label} aria-pressed={category === label}
            onClick={() => setCategory(label)}>{label}</button>)}
        </nav>
        <div className="radar-study-results">
          {filtered.map(study => <button key={study.name} aria-pressed={study.active} onClick={study.toggle}>
            <span className="radar-study-dot" style={{ backgroundColor: study.color }} aria-hidden="true"/>
            <span>{study.name}{study.description && <small>{study.description}</small>}</span>
            {study.active && <span aria-hidden="true">✓</span>}
          </button>)}
          {!filtered.length && <p role="status">No matching indicators.</p>}
        </div>
      </div>
      <footer><button onClick={onClear}>Clear indicators</button></footer>
    </div>
  </dialog>;
}
