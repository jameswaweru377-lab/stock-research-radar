"use client";
import {DismissibleDetails} from "./dismissible-details";

export function MoversControls({ query, showSpecial, onQueryChange, onShowSpecialChange, afterHours=false, onAfterHoursChange, showSuspect=false, onShowSuspectChange, hideSearch=false }: {
  query: string;
  showSpecial: boolean;
  hideSearch?:boolean;
  showSuspect?: boolean;
  onShowSuspectChange?: (value: boolean) => void;
  onQueryChange: (value: string) => void;
  onShowSpecialChange: (value: boolean) => void;
  afterHours?:boolean;
  onAfterHoursChange?:(value:boolean)=>void;
}) {
  return <div className="terminal-movers-controls">
    {!hideSearch&&<label className="terminal-movers-search">
      <span className="sr-only">Search movers</span>
      <input type="search" aria-label="Filter ranked securities" placeholder="Filter ticker or company"
        className="control terminal-theme-control" value={query} onChange={event => onQueryChange(event.target.value)}/>
    </label>}
    <DismissibleDetails className="terminal-movers-filter">
      <summary className="terminal-movers-filter-trigger" aria-label="Mover filters" title="Mover filters">
        <svg aria-hidden="true" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 4h14l-5.5 6.2v4.3l-3 1.5v-5.8L3 4z"/>
        </svg>
        <span>Filters</span>
        <span className="terminal-movers-filter-chevron" aria-hidden="true">⌄</span>
      </summary>
      <div className="terminal-movers-filter-panel">
        {onAfterHoursChange&&<label className="terminal-movers-filter-option"><input type="checkbox" checked={afterHours} onChange={event=>onAfterHoursChange(event.target.checked)}/><span><strong>After hours</strong><small>Latest available delayed SIP after-hours ranking.</small></span></label>}
        <label className="terminal-movers-filter-option">
          <input type="checkbox" checked={showSpecial} onChange={event => onShowSpecialChange(event.target.checked)}/>
          <span>
            <strong>Show warrants and rights</strong>
            <small>Also includes units and securities under $1.</small>
          </span>
        </label>
        {onShowSuspectChange&&<label className="terminal-movers-filter-option">
          <input type="checkbox" checked={showSuspect} onChange={event => onShowSuspectChange(event.target.checked)}/>
          <span>
            <strong>Show likely data errors</strong>
            <small>Huge moves on little money traded, or over 10× in a day. Usually a split the feed missed.</small>
          </span>
        </label>}
      </div>
    </DismissibleDetails>
  </div>;
}
