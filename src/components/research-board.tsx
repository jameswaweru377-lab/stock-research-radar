"use client";

import Link from "next/link";
import { CompanyLogo } from "./company-logo";
import { useEffect, useRef, useState, useSyncExternalStore, type DragEvent } from "react";
import { researchProfiles } from "@/lib/data/seed";
import {
  boardKey,
  createResearchBoard,
  moveResearchCard,
  noteLimit,
  readResearchBoard,
  researchStages,
  updateResearchNote,
  writeResearchBoard,
  type ResearchCard,
  type ResearchStage,
} from "@/lib/research-board";
import styles from "./research-board.module.css";

const changeEvent = "radar:research-board";
const dragType = "application/x-radar-research-symbol";
const serverSnapshot = JSON.stringify({ cards: createResearchBoard(), status: "ready" });
const profileBySymbol = new Map(researchProfiles.map(stock => [stock.symbol, stock]));
const getSnapshot = () => JSON.stringify(readResearchBoard());
const getServerSnapshot = () => serverSnapshot;

function subscribe(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === boardKey || event.key === null) listener();
  }
  window.addEventListener(changeEvent, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function ResearchBoard() {
  const saved: ReturnType<typeof readResearchBoard> = JSON.parse(useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot));
  const [sessionCards, setSessionCards] = useState<ResearchCard[] | null>(null);
  const [query, setQuery] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropStage, setDropStage] = useState<ResearchStage | null>(null);
  const focusAfterMove = useRef<string | null>(null);
  const dragSymbol = useRef<string | null>(null);
  const cards = sessionCards ?? saved.cards;
  const normalizedQuery = query.trim().toLowerCase();
  const matchingCards = cards.filter(card => {
    const profile = profileBySymbol.get(card.symbol);
    return profile && [card.symbol, profile.name, profile.sector, profile.industry]
      .some(value => value.toLowerCase().includes(normalizedQuery));
  });
  const isTemporary = sessionCards !== null || saved.status !== "ready";

  useEffect(() => {
    if (!focusAfterMove.current) return;
    document.getElementById(`research-stage-${focusAfterMove.current}`)?.focus();
    focusAfterMove.current = null;
  });

  function save(next: ResearchCard[]) {
    if (isTemporary || !writeResearchBoard(next)) {
      setSessionCards(next);
      return false;
    }
    window.dispatchEvent(new Event(changeEvent));
    return true;
  }

  function move(symbol: string, stage: ResearchStage, restoreFocus: boolean) {
    const next = moveResearchCard(cards, symbol, stage);
    if (next === cards) return;
    if (restoreFocus) focusAfterMove.current = symbol;
    const persisted = save(next);
    setAnnouncement(`${symbol} moved to ${researchStages.find(item => item.id === stage)?.label}.${persisted ? "" : " This change is not saved."}`);
  }

  function startDrag(event: DragEvent<HTMLSpanElement>, symbol: string) {
    event.dataTransfer.setData(dragType, symbol);
    event.dataTransfer.effectAllowed = "move";
    dragSymbol.current = symbol;
    setDragging(symbol);
  }

  function endDrag() {
    dragSymbol.current = null;
    setDragging(null);
    setDropStage(null);
  }

  function allowDrop(event: DragEvent<HTMLElement>, stage: ResearchStage) {
    if (!dragSymbol.current || !event.dataTransfer.types.includes(dragType)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropStage(stage);
  }

  function drop(event: DragEvent<HTMLElement>, stage: ResearchStage) {
    if (!dragSymbol.current || !event.dataTransfer.types.includes(dragType)) return;
    event.preventDefault();
    const symbol = event.dataTransfer.getData(dragType);
    if (symbol === dragSymbol.current) move(symbol, stage, false);
    endDrag();
  }

  return (
    <div className={styles.board}>
      <section className={`panel ${styles.tools}`} aria-label="Research board controls">
        <div className={styles.intro}>
          <span className="badge" data-status="demo">Bundled research profiles</span>
          <p className="text-sm">These stages reflect your research progress, not a ranking or recommendation to trade. All names start in Inbox.</p>
        </div>
        <label className={styles.search}>
          <span className="font-semibold text-sm">Search board</span>
          <input className="control" type="search" value={query} onChange={event => setQuery(event.target.value)}
            maxLength={100} placeholder="Symbol, company or sector" />
        </label>
        <div className={styles.storage}>
          <p className="text-sm font-semibold" role="status">
            <span className={styles.storageDot} data-temporary={isTemporary} aria-hidden="true" />
            {isTemporary ? "Session only · not saved" : "Browser storage ready"}
          </p>
          <p className="muted text-xs">
            {saved.status === "invalid" ? "The saved board cannot be read. It will not be overwritten. " :
              isTemporary ? "Browser storage is unavailable or could not save your changes. " : ""}
            Stages and notes stay on this device, separate from your watchlist. They are not synced or encrypted; clearing site data removes them.
          </p>
        </div>
      </section>

      <div className={styles.boardSummary}>
        <p className="text-sm muted" role="status">
          {matchingCards.length} of {cards.length} research names {normalizedQuery ? "match your search" : "on your board"}
        </p>
        <p className="muted text-xs">Move cards with the stage selector<span className={styles.dragInstruction}> or drag their handle</span>. Notes save as you type.</p>
      </div>

      <nav className={styles.stageJumps} aria-label="Jump to research stage">
        {researchStages.map(stage => (
          <a className="control" key={stage.id} href={`#lane-${stage.id}`}>
            {stage.label} · {cards.filter(card => card.stage === stage.id).length}
          </a>
        ))}
      </nav>

      <div className={styles.lanes}>
        {researchStages.map(stage => {
          const items = matchingCards.filter(card => card.stage === stage.id);
          const total = cards.filter(card => card.stage === stage.id).length;
          return (
            <section key={stage.id} id={`lane-${stage.id}`} className={styles.lane}
              aria-labelledby={`lane-title-${stage.id}`} data-stage={stage.id} data-kind={stage.id === "inbox" ? "rest" : stage.id === "investigating" ? "shop" : stage.id === "shortlist" ? "good" : "health"}
              data-drop-target={dropStage === stage.id && dragging !== null}
              onDragOver={event => allowDrop(event, stage.id)}
              onDragLeave={event => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                  setDropStage(current => current === stage.id ? null : current);
                }
              }}
              onDrop={event => drop(event, stage.id)}>
              <header className={styles.laneHeader}>
                <div className={styles.laneHeading}>
                  <span className={styles.stageMarker} aria-hidden="true" />
                  <h2 id={`lane-title-${stage.id}`}>{stage.label}</h2>
                  <span className={styles.laneCount} aria-label={`${total} research names`}>{total}</span>
                </div>
                <p className="muted text-xs">{stage.description}</p>
              </header>
              {items.length ? (
                <ul className={styles.cardList}>
                  {items.map(card => {
                    const profile = profileBySymbol.get(card.symbol)!;
                    const noteId = `research-note-${card.symbol}`;
                    return (
                      <li key={card.symbol}>
                        <article className={styles.researchCard} data-dragging={dragging === card.symbol} aria-labelledby={`research-title-${card.symbol}`}>
                          <div className={styles.cardHeading}>
                            <span className={styles.ticker}><CompanyLogo symbol={card.symbol} size={25}/> {card.symbol}</span>
                            <span className={styles.dragHandle} draggable onDragStart={event => startDrag(event, card.symbol)}
                              onDragEnd={endDrag} aria-hidden="true" title="Drag to another stage">
                              <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor">
                                {[3, 8, 13].map(y => <g key={y}><circle cx="5" cy={y} r="1.35" /><circle cx="11" cy={y} r="1.35" /></g>)}
                              </svg>
                            </span>
                          </div>
                          <h3 id={`research-title-${card.symbol}`}>
                            <Link className={styles.companyLink} href={`/stocks/${card.symbol}`} prefetch={false}>{profile.name}<span aria-hidden="true">↗</span></Link>
                          </h3>
                          <p className={styles.industry}>{profile.industry}</p>
                          <p className={styles.question}>{profile.question}</p>
                          <label className={styles.stageControl}>
                            <span className="muted text-xs">Stage<span className="sr-only"> for {card.symbol}</span></span>
                            <select className={styles.select} id={`research-stage-${card.symbol}`} value={card.stage}
                              onChange={event => move(card.symbol, event.target.value as ResearchStage, true)}>
                              {researchStages.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}
                            </select>
                          </label>
                          <details className={styles.notes}>
                            <summary>{card.note ? "Edit browser note" : "Add browser note"}<span className="sr-only"> for {card.symbol}</span></summary>
                            <label className="sr-only" htmlFor={noteId}>Research note for {card.symbol}</label>
                            <textarea id={noteId} value={card.note} placeholder="Questions, sources or next steps..."
                              maxLength={noteLimit} rows={4} onChange={event => save(updateResearchNote(cards, card.symbol, event.target.value))} />
                            <p className="muted text-xs">{card.note.length}/{noteLimit} characters · {isTemporary ? "Not saved" : "Saved in browser"}</p>
                          </details>
                        </article>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className={styles.empty}>
                  <span className={styles.emptyIcon} aria-hidden="true">+</span>
                  <p className="font-semibold">{total ? "No matching cards" : "No names here yet"}</p>
                  <p className="muted text-xs">{total ? "Try another search." : "Move a card here using its stage selector."}</p>
                </div>
              )}
            </section>
          );
        })}
      </div>
      <p className="sr-only" role="status">{announcement}</p>
    </div>
  );
}
