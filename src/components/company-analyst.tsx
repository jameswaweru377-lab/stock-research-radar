"use client";

import { deriveAnalystBrief, type AnalystBrief, type AnalystItem } from "../lib/studio/analyst";
import type { CompanyResearch, MarketResearch, NewsEvidence } from "../lib/studio/types";
import { BrowserAnalyst } from "./browser-analyst";
import styles from "./company-analyst.module.css";

function EvidenceGroup({ title, entries, empty, className }: {
  title: string; entries: AnalystItem[]; empty: string; className?: string;
}) {
  return <div className={className ?? styles.group}>
    <h4 className="font-semibold">{title}</h4>
    {entries.length ?
      <ul className={styles.items}>{entries.map(item => <li key={item.id}>
        <p>{item.text}</p>
        <p className={styles.source}>{item.source}</p>
      </li>)}</ul> :
      <p className="muted text-sm">{empty}</p>}
  </div>;
}

function exportBrief(brief: AnalystBrief) {
  const blob = new Blob([JSON.stringify(brief, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "stock-radar-" + brief.symbol.toLowerCase() + "-analyst.json";
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CompanyAnalystView({ brief }: { brief: AnalystBrief }) {
  return <section className={styles.analyst} aria-label="Research analyst">
    <div className={styles.heading}>
      <h3 className="font-semibold">Evidence explained</h3>
      <span className="badge">Deterministic</span>
    </div>
    <p className={styles.summary}>{brief.summary}</p>
    <p className="muted text-xs">Automatic rules, not a language model. This interpretation uses the dated evidence below and does not change company research scores or suggest trades.</p>
    <div className={styles.grid}>
      <EvidenceGroup title="Evidence-supported strengths" entries={brief.strengths} empty="No supported strengths in the available evidence." />
      <EvidenceGroup title="Cautions" entries={brief.cautions} empty="No further caution is inferred; this does not establish safety." />
    </div>
    <details className={styles.detail}>
      <summary>Reported evidence and sources ({brief.facts.length})</summary>
      <EvidenceGroup title="Dated observations" entries={brief.facts} empty="No comparable dated observations are available." />
    </details>
    <details className={styles.detail}>
      <summary>Open questions ({brief.questions.length})</summary>
      <EvidenceGroup title="What still needs verification" entries={brief.questions} empty="No additional questions are generated." />
    </details>
    <details className={styles.detail}>
      <summary>Optional local AI-assisted focus</summary>
      <div className={styles.local}>
        <BrowserAnalyst key={JSON.stringify(brief)} brief={brief}/>
        <p className="muted text-sm">No hosted inference is connected. Optional local drafts use an already-installed offline model on your own computer to select existing evidence. They cannot add new claims, change scores or establish price impact.</p>
        <button type="button" className="control" onClick={() => exportBrief(brief)}>Export local analyst input</button>
        <p className="muted text-xs">Run the optional Node 24 local analyst command from the repository with the exported file. A local draft is not financial advice and must be reviewed against the evidence.</p>
      </div>
    </details>
  </section>;
}

export function CompanyAnalyst({ company, market, news }: {
  company: CompanyResearch; market: MarketResearch; news: NewsEvidence;
}) {
  return <CompanyAnalystView brief={deriveAnalystBrief(company, market, news)} />;
}
