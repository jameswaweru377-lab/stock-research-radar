"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export type StudyGroup = "Indicators" | "Strategies" | "Patterns";
export type ChartStudy = {
  name: string;
  category: string;
  group?: StudyGroup;
  active: boolean;
  color?: string;
  description?: string;
  toggle: () => void;
};

const groups: StudyGroup[] = ["Indicators", "Strategies", "Patterns"];

export function ChartIndicatorDialog({ studies, onClose, onClear, footer }: {
  studies: ChartStudy[];
  onClose: () => void;
  onClear: () => void;
  footer?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  const [section, setSection] = useState<"technicals" | "added">("technicals");
  const [group, setGroup] = useState<StudyGroup>("Indicators");
  const groupOf = (study: ChartStudy): StudyGroup => study.group ?? "Indicators";
  const present = groups.filter(label => studies.some(study => groupOf(study) === label));
  const active = studies.filter(study => study.active);
  const query = search.trim().toLowerCase();
  const pool = section === "added" ? active : studies;
  const filtered = pool.filter(study =>
    study.name.toLowerCase().includes(query) &&
    (query || section === "added" || groupOf(study) === group)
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
      <header><h2 id="radar-study-title">Indicators, metrics, and strategies</h2><button aria-label="Close indicators" onClick={onClose}>×</button></header>
      <label className="radar-study-search">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="m15.5 15.5 5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
        <input type="search" aria-label="Search indicators" placeholder="Search" value={search} autoFocus
          onChange={event => setSearch(event.target.value)}/>
      </label>
      <div className="radar-study-browser">
        <nav aria-label="Indicator sections">
          <p>On this chart</p>
          <button aria-pressed={section === "added"} onClick={() => setSection("added")}>Added <b>{active.length}</b></button>
          <p>Built-in</p>
          <button aria-pressed={section === "technicals"} onClick={() => setSection("technicals")}>Technicals</button>
        </nav>
        <div className="radar-study-main">
          {section === "technicals" && !query && <div className="radar-study-pills" role="group" aria-label="Script type">
            {present.map(label => <button key={label} aria-pressed={group === label} onClick={() => setGroup(label)}>{label}</button>)}
          </div>}
          <p className="radar-study-column">Script name</p>
          <div className="radar-study-results">
            {filtered.map(study => <button key={study.name} aria-pressed={study.active} onClick={study.toggle}>
              <span className="radar-study-dot" style={{ backgroundColor: study.color }} aria-hidden="true"/>
              <span>{study.name}{study.description && <small>{study.description}</small>}</span>
              <span className="radar-study-state" aria-hidden="true">{study.active ? "✓" : "+"}</span>
            </button>)}
            {!filtered.length && <p role="status">{section === "added" ? "Nothing added to this chart yet." : "No matching indicators."}</p>}
          </div>
        </div>
      </div>
      <footer>{footer}<button onClick={onClear}>Clear indicators</button></footer>
    </div>
  </dialog>;
}
